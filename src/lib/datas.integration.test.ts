import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Disposable PostgreSQL with fictitious rows, never Cloud credentials.
describe.skipIf(!existsSync('/usr/bin/initdb'))('edição de datas — banco isolado', () => {
  let dir = '';
  const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const env = { PATH: process.env['PATH'], PGSSLMODE: 'disable', PGHOST: '127.0.0.1', PGPORT: '55441', PGDATABASE: 'postgres', PGUSER: 'nobody', PGPASSWORD: '' };
  const pg = (sql: string) => execFileSync('psql', ['-X','-v','ON_ERROR_STOP=1','-At'], { env, input: sql, encoding: 'utf8', stdio: ['pipe','pipe','pipe'] });
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(),'datas-pg-'));
    execFileSync('chown',['nobody:nogroup',dir]);
    execFileSync('runuser',['-u','nobody','--',realpathSync('/usr/bin/initdb'),'-D',join(dir,'data'),'-A','trust','--no-locale'],{stdio:'pipe'});
    execFileSync('runuser',['-u','nobody','--',realpathSync('/usr/bin/pg_ctl'),'-D',join(dir,'data'),'-l',join(dir,'log'),'-o',`-h 127.0.0.1 -p 55441 -k ${dir}`,'-w','start'],{stdio:'pipe'});
    pg(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      CREATE TABLE emprestimos(id uuid PRIMARY KEY,user_id uuid,status text DEFAULT 'ativo',renegociado_em timestamptz,data_emprestimo date,dia_vencimento integer,valor_principal numeric DEFAULT 800,taxa_juros_mensal numeric DEFAULT 38);
      CREATE TABLE cobrancas_juros(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,emprestimo_id uuid,mes_referencia date,valor_previsto numeric,valor_pago numeric,data_vencimento date,data_pagamento date,status text DEFAULT 'pendente',substituida_acordo_id uuid,desconto_antecipacao numeric DEFAULT 0,UNIQUE(emprestimo_id,mes_referencia));
      CREATE TABLE pagamentos(emprestimo_id uuid);
      CREATE TABLE pagamento_partes(emprestimo_id uuid);
      CREATE TABLE comprovantes_pagamento(emprestimo_id uuid);
      CREATE TABLE acordo_origens(emprestimo_id uuid);
      CREATE TABLE acordos(emprestimo_id uuid);`);
    pg(readFileSync('drizzle/migrations/0033_editar_datas_emprestimo.sql','utf8'));
  },30000);
  afterAll(() => {
    if (dir && existsSync(join(dir,'data','postmaster.pid'))) execFileSync('runuser',['-u','nobody','--',realpathSync('/usr/bin/pg_ctl'),'-D',join(dir,'data'),'-m','immediate','-w','stop'],{stdio:'pipe'});
    if (dir) rmSync(dir,{recursive:true,force:true});
  });
  const fixture = `BEGIN; SELECT set_config('request.jwt.claim.sub','${owner}',true);
    INSERT INTO emprestimos(id,user_id,data_emprestimo,dia_vencimento) VALUES('${id}','${owner}','2026-12-21',27);
    INSERT INTO cobrancas_juros(user_id,emprestimo_id,mes_referencia,data_vencimento,valor_previsto) VALUES('${owner}','${id}','2026-12-01','2026-12-27',304),('${owner}','${id}','2027-01-01','2027-01-27',304);`;
  const call = `PERFORM editar_datas_emprestimo('${id}','2026-12-21',27);`;
  const reject = (change: string, action=call) => expect(pg(fixture+change+`DO $$ BEGIN BEGIN ${action} RAISE EXCEPTION 'ACEITOU'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='ACEITOU' THEN RAISE; END IF; END; IF (SELECT count(*) FROM cobrancas_juros)<>2 OR (SELECT dia_vencimento FROM emprestimos)<>27 THEN RAISE EXCEPTION 'ALTEROU'; END IF; END $$; ROLLBACK;`)).toContain('ROLLBACK');
  it('remove dezembro incorreto e preserva janeiro 27, juros 304 e principal 800', () => expect(pg(fixture+`DO $$ BEGIN ${call} IF (SELECT count(*) FROM cobrancas_juros)<>1 OR NOT EXISTS(SELECT 1 FROM cobrancas_juros WHERE data_vencimento='2027-01-27' AND valor_previsto=304) OR (SELECT valor_principal FROM emprestimos)<>800 THEN RAISE EXCEPTION 'INCORRETO'; END IF; END $$; ROLLBACK;`)).toContain('ROLLBACK'));
  it('editar liberação para janeiro e dia 31 gera fevereiro 28', () => expect(pg(fixture+`DO $$ BEGIN PERFORM editar_datas_emprestimo('${id}','2026-01-15',31); IF NOT EXISTS(SELECT 1 FROM cobrancas_juros WHERE data_vencimento='2026-02-28') OR (SELECT dia_vencimento FROM emprestimos)<>31 THEN RAISE EXCEPTION 'INCORRETO'; END IF; END $$; ROLLBACK;`)).toContain('ROLLBACK'));
  it('recusa outro dono',()=>reject("SELECT set_config('request.jwt.claim.sub','cccccccc-cccc-4ccc-8ccc-cccccccccccc',true);"));
  it('recusa anônimo',()=>reject("SELECT set_config('request.jwt.claim.sub','',true);"));
  it('recusa pagamento parcial',()=>reject('UPDATE cobrancas_juros SET valor_pago=10;'));
  it('recusa comprovante',()=>reject(`INSERT INTO comprovantes_pagamento VALUES('${id}');`));
  it('recusa histórico de amortização',()=>reject(`INSERT INTO pagamento_partes VALUES('${id}');`));
  it('recusa acordo',()=>reject(`INSERT INTO acordo_origens VALUES('${id}');`));
  it('recusa data futura',()=>reject('',`PERFORM editar_datas_emprestimo('${id}',current_date+10,27);`));
  it('recusa dia inválido',()=>reject('',`PERFORM editar_datas_emprestimo('${id}','2026-12-21',32);`));
});
