import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Never uses Cloud credentials: a disposable local PostgreSQL cluster, fictitious rows only.
describe.skipIf(!existsSync("/usr/bin/initdb"))("acordo agrupado — PostgreSQL isolado", () => {
  let dir = "";
  const port = "55439";
  const owner = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const loan1 = "11111111-1111-4111-8111-111111111111";
  const loan2 = "22222222-2222-4222-8222-222222222222";
  const loan3 = "33333333-3333-4333-8333-333333333333";
  const key = "44444444-4444-4444-8444-444444444444";
  const localEnv = { PATH: process.env["PATH"], PGSSLMODE: "disable", PGTZ: "America/Sao_Paulo", PGHOST: "127.0.0.1", PGPORT: port, PGDATABASE: "postgres", PGUSER: "nobody", PGPASSWORD: "" };
  const pg = (sql: string) => execFileSync("psql", ["-X", "-v", "ON_ERROR_STOP=1", "-At"], { env: localEnv, input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  const origins = JSON.stringify([{emprestimo:loan1,principalEsperado:5000,jurosEsperados:620},{emprestimo:loan2,principalEsperado:2200,jurosEsperados:0}]);
  const call = (os = origins, amount = 7200) => `public.criar_acordo_agrupado('${os}'::jsonb,${amount},20,6,current_date+30,'Acordo fictício de dois contratos','${key}')`;
  const fixture = `
    BEGIN;
    SELECT set_config('request.jwt.claim.sub','${owner}',true);
    INSERT INTO public.emprestimos(id,user_id,cliente_id,valor_principal) VALUES
      ('${loan1}','${owner}','cccccccc-cccc-4ccc-8ccc-cccccccccccc',5000),
      ('${loan2}','${owner}','cccccccc-cccc-4ccc-8ccc-cccccccccccc',2200),
      ('${loan3}','${owner}','cccccccc-cccc-4ccc-8ccc-cccccccccccc',1000);
    INSERT INTO public.cobrancas_juros(emprestimo_id,user_id,valor_previsto,valor_pago,data_vencimento) VALUES
      ('${loan1}','${owner}',850,230,current_date+1),('${loan2}','${owner}',0,0,current_date+1),('${loan3}','${owner}',100,0,current_date+1);
  `;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "acordos-pg-"));
    execFileSync("chown", ["nobody:nogroup", dir]);
    execFileSync("runuser", ["-u", "nobody", "--", realpathSync("/usr/bin/initdb"), "-D", join(dir,"data"), "-A", "trust", "--no-locale"], { stdio: "pipe" });
    execFileSync("runuser", ["-u", "nobody", "--", realpathSync("/usr/bin/pg_ctl"), "-D", join(dir,"data"), "-l", join(dir,"server.log"), "-o", `-h 127.0.0.1 -p ${port} -k ${dir}`, "-w", "start"], { stdio: "pipe" });
    pg(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      CREATE TABLE public.emprestimos(id uuid PRIMARY KEY,user_id uuid,cliente_id uuid,valor_principal numeric,status text DEFAULT 'ativo',socio_id uuid,juros_diario numeric DEFAULT 0,juros_atraso_cada_dias integer DEFAULT 1);
      CREATE TABLE public.cobrancas_juros(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),emprestimo_id uuid,user_id uuid,valor_previsto numeric,valor_pago numeric DEFAULT 0,data_vencimento date,data_pagamento date,status text DEFAULT 'pendente');
      CREATE TABLE public.pagamentos(id uuid,emprestimo_id uuid);
      CREATE TABLE public.pagamento_partes(emprestimo_id uuid,tipo text,valor numeric);
      CREATE TABLE public.socio_capital_origem(emprestimo_id uuid);
      CREATE TABLE public.comprovantes_pagamento(emprestimo_id uuid,status text);
    `);
    pg(readFileSync("drizzle/migrations/0026_acordos_parcelados_sac.sql","utf8"));
    pg(readFileSync("drizzle/migrations/0030_acordos_multiplos_contratos.sql","utf8"));
    pg("CREATE TABLE public.socios(id uuid PRIMARY KEY,user_id uuid); ALTER TABLE emprestimos ADD COLUMN taxa_socio numeric;");
    pg(readFileSync("drizzle/migrations/0031_acordo_taxa_socio_negociada.sql","utf8"));
  }, 30000);
  afterAll(() => {
    if (dir && existsSync(join(dir,"data","postmaster.pid"))) execFileSync("runuser", ["-u","nobody","--",realpathSync("/usr/bin/pg_ctl"),"-D",join(dir,"data"),"-m","immediate","-w","stop"], {stdio:"pipe"});
    if (dir) rmSync(dir,{recursive:true,force:true});
  });
  const reject = (change: string, os = origins, amount = 7200) => {
    const result = pg(fixture + change + `DO $$ BEGIN
      BEGIN PERFORM ${call(os,amount)}; RAISE EXCEPTION 'ACEITOU';
      EXCEPTION WHEN OTHERS THEN IF SQLERRM='ACEITOU' THEN RAISE; END IF; END;
      IF EXISTS(SELECT 1 FROM acordos) OR EXISTS(SELECT 1 FROM emprestimos WHERE renegociado_em IS NOT NULL) THEN RAISE EXCEPTION 'ALTEROU'; END IF;
    END $$; ROLLBACK;`);
    expect(result).toContain("ROLLBACK");
  };
  it("cria um acordo para dois contratos, preserva abatimento e deixa o terceiro intacto; recebimento parcial não fecha parcela", () => {
    expect(pg(fixture + `DO $$ DECLARE a uuid; p uuid; restante record; BEGIN
      a:=${call()};
      IF ${call()}<>a OR (SELECT count(*) FROM acordos)<>1 THEN RAISE EXCEPTION 'Duplicou'; END IF;
      IF (SELECT count(*) FROM acordo_origens WHERE acordo_id=a)<>2 OR (SELECT count(*) FROM acordo_parcelas WHERE acordo_id=a)<>6 THEN RAISE EXCEPTION 'Origem ou parcelas incorretas'; END IF;
      IF (SELECT principal_origem FROM acordos WHERE id=a)<>7200 OR (SELECT juros_abertos_origem FROM acordos WHERE id=a)<>620 THEN RAISE EXCEPTION 'Total incorreto'; END IF;
      IF (SELECT count(*) FROM emprestimos WHERE renegociado_em IS NOT NULL)<>2 OR (SELECT count(*) FROM cobrancas_juros WHERE substituida_acordo_id=a)<>2 THEN RAISE EXCEPTION 'Substituiu errado'; END IF;
      IF (SELECT valor_pago FROM cobrancas_juros WHERE emprestimo_id='${loan1}')<>230 THEN RAISE EXCEPTION 'Perdeu abatimento'; END IF;
      SELECT id INTO p FROM acordo_parcelas WHERE acordo_id=a AND numero=1;
      PERFORM receber_parcela_acordo(p,230,current_date,'55555555-5555-4555-8555-555555555555');
      IF (SELECT valor_pago FROM acordo_parcelas WHERE id=p)<>230 OR (SELECT status FROM acordos WHERE id=a)<>'ativo' THEN RAISE EXCEPTION 'Recebimento incorreto'; END IF;
      FOR restante IN SELECT * FROM acordo_parcelas WHERE acordo_id=a ORDER BY numero LOOP
        PERFORM receber_parcela_acordo(restante.id,restante.amortizacao+restante.juros-restante.valor_pago,current_date,gen_random_uuid());
      END LOOP;
      IF (SELECT status FROM acordos WHERE id=a)<>'quitado' OR (SELECT sum(valor_pago) FROM acordo_parcelas WHERE acordo_id=a)<>12240 THEN RAISE EXCEPTION 'Quitação incorreta'; END IF;
    END $$; ROLLBACK;`)).toContain("ROLLBACK");
  });
  it("recusa contratos de clientes diferentes sem substituir nada", () => reject(`UPDATE emprestimos SET cliente_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd' WHERE id='${loan2}';`));
  it("recusa contrato de outro credor", () => reject(`UPDATE emprestimos SET user_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' WHERE id='${loan2}';`));
  it("recusa contrato repetido", () => reject("",JSON.stringify([{emprestimo:loan1,principalEsperado:5000,jurosEsperados:620},{emprestimo:loan1,principalEsperado:5000,jurosEsperados:620}])));
  it("recusa valores desatualizados em qualquer origem", () => reject(`UPDATE cobrancas_juros SET valor_pago=240 WHERE emprestimo_id='${loan1}';`));
  it("recusa montante acima da soma restante", () => reject("",origins,7821));
  it("recusa comprovante pendente", () => reject(`INSERT INTO comprovantes_pagamento VALUES('${loan2}','aguardando');`));
  it("recusa capital com intermediário", () => reject(`INSERT INTO socio_capital_origem VALUES('${loan2}');`));
  it("recusa acesso anônimo", () => reject("SELECT set_config('request.jwt.claim.sub','',true);"));
  const partner="66666666-6666-4666-8666-666666666666";
  const partnerFixture=`INSERT INTO socios VALUES('${partner}','${owner}'); UPDATE emprestimos SET socio_id='${partner}',taxa_socio=12.5 WHERE id='${loan2}';`;
  const withPartner=(rate:number|null=5,id=partner)=>JSON.stringify([{emprestimo:loan1,principalEsperado:5000,jurosEsperados:620},{emprestimo:loan2,principalEsperado:2200,jurosEsperados:0,socioEsperado:id,taxaSocio:rate}]);
  it("aceita taxa negociada do sócio, preserva taxa original e guarda capital exato",()=>{
    expect(pg(fixture+partnerFixture+`DO $$ DECLARE a uuid; BEGIN a:=${call(withPartner())};
    IF (SELECT taxa_socio FROM emprestimos WHERE id='${loan2}')<>12.5 THEN RAISE EXCEPTION 'Alterou contrato'; END IF;
    IF NOT EXISTS(SELECT 1 FROM acordo_origens WHERE acordo_id=a AND socio_id='${partner}' AND taxa_socio=5 AND capital_socio=2200) THEN RAISE EXCEPTION 'Divisão incorreta'; END IF;
    END $$; ROLLBACK;`)).toContain("ROLLBACK");
  });
  it("distribui desconto no principal em centavos",()=>{
    expect(pg(fixture+partnerFixture+`DO $$ DECLARE a uuid; BEGIN a:=${call(withPartner(10),7000)};
    IF (SELECT capital_socio FROM acordo_origens WHERE acordo_id=a AND socio_id='${partner}')<>2138.89 THEN RAISE EXCEPTION 'Capital incorreto'; END IF;
    END $$; ROLLBACK;`)).toContain("ROLLBACK");
  });
  it("não converte juros antigos em capital do sócio",()=>{
    expect(pg(fixture+partnerFixture+`DO $$ DECLARE a uuid; BEGIN a:=${call(withPartner(),7800)};
    IF (SELECT capital_socio FROM acordo_origens WHERE acordo_id=a AND socio_id='${partner}')<>2200 THEN RAISE EXCEPTION 'Capitalizou juros'; END IF;
    END $$; ROLLBACK;`)).toContain("ROLLBACK");
  });
  it("recusa taxa ausente",()=>reject(partnerFixture,withPartner(null)));
  it("recusa taxa acima da taxa da cliente",()=>reject(partnerFixture,withPartner(21)));
  it("recusa sócio trocado",()=>reject(partnerFixture,withPartner(5,owner)));
  it("recusa sócio de outro credor",()=>reject(partnerFixture+`UPDATE socios SET user_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';`,withPartner()));

  it("sócio recebe capital progressivamente apenas após juros completos, com quitação sem duplicar",()=>{
    expect(pg(fixture+partnerFixture+`DO $$ DECLARE a uuid; p record; BEGIN a:=${call(withPartner())};
    SELECT * INTO p FROM acordo_parcelas WHERE acordo_id=a AND numero=1;
    PERFORM receber_parcela_acordo(p.id,230,current_date,'77777777-7777-4777-8777-777777777777');
    IF (SELECT valor_pago FROM acordo_parcelas WHERE id=p.id)<>230 THEN RAISE EXCEPTION 'Parcial incorreto'; END IF;
    PERFORM receber_parcela_acordo(p.id,230,current_date,'77777777-7777-4777-8777-777777777777');
    IF (SELECT valor_pago FROM acordo_parcelas WHERE id=p.id)<>230 THEN RAISE EXCEPTION 'Duplicou parcial'; END IF;
    FOR p IN SELECT * FROM acordo_parcelas WHERE acordo_id=a ORDER BY numero LOOP
      PERFORM receber_parcela_acordo(p.id,p.amortizacao+p.juros-p.valor_pago,current_date,gen_random_uuid());
    END LOOP;
    IF (SELECT status FROM acordos WHERE id=a)<>'quitado' OR (SELECT sum(valor_pago) FROM acordo_parcelas WHERE acordo_id=a)<>12240 THEN RAISE EXCEPTION 'Quitação incorreta'; END IF;
    IF (SELECT count(*) FROM acordo_origens WHERE acordo_id=a AND socio_id='${partner}')<>1 THEN RAISE EXCEPTION 'Duplicou capital'; END IF;
    END $$; ROLLBACK;`)).toContain("ROLLBACK");
  });
  it("outro usuário não lê termos do acordo diretamente e não pode alterar snapshots",()=>{
    expect(pg(fixture+partnerFixture+`SELECT ${call(withPartner())};
      SELECT set_config('request.jwt.claim.sub','${partner}',true);
      SET LOCAL ROLE authenticated;
      DO $$ BEGIN IF EXISTS(SELECT 1 FROM acordo_origens) THEN RAISE EXCEPTION 'Vazou dados'; END IF;
        BEGIN UPDATE acordo_origens SET taxa_socio=100; RAISE EXCEPTION 'ACEITOU';
        EXCEPTION WHEN insufficient_privilege THEN NULL; END;
      END $$; RESET ROLE; ROLLBACK;`)).toContain("ROLLBACK");
  });

});
