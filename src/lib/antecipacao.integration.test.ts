import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Disposable PostgreSQL with fictitious rows, never Cloud credentials.
describe.skipIf(!existsSync('/usr/bin/initdb'))('antecipação — banco isolado', () => {
  let dir = '';
  const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const env = { PATH: process.env['PATH'], PGSSLMODE: 'disable', PGHOST: '127.0.0.1', PGPORT: '55440', PGDATABASE: 'postgres', PGUSER: 'nobody', PGPASSWORD: '' };
  const pg = (sql: string) => execFileSync('psql', ['-X','-v','ON_ERROR_STOP=1','-At'], { env, input: sql, encoding: 'utf8', stdio: ['pipe','pipe','pipe'] });
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(),'antecipacao-pg-'));
    execFileSync('chown',['nobody:nogroup',dir]);
    execFileSync('runuser',['-u','nobody','--',realpathSync('/usr/bin/initdb'),'-D',join(dir,'data'),'-A','trust','--no-locale'],{stdio:'pipe'});
    execFileSync('runuser',['-u','nobody','--',realpathSync('/usr/bin/pg_ctl'),'-D',join(dir,'data'),'-l',join(dir,'log'),'-o',`-h 127.0.0.1 -p 55440 -k ${dir}`,'-w','start'],{stdio:'pipe'});
    pg(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      CREATE TABLE clientes(id uuid PRIMARY KEY,user_id uuid);
      CREATE TABLE emprestimos(id uuid PRIMARY KEY,user_id uuid,cliente_id uuid,status text DEFAULT 'ativo',renegociado_em timestamptz,juros_diario numeric DEFAULT 50,juros_atraso_cada_dias integer DEFAULT 2);
      CREATE TABLE cobrancas_juros(id uuid PRIMARY KEY,user_id uuid,emprestimo_id uuid,valor_previsto numeric DEFAULT 100,valor_pago numeric,data_vencimento date,data_pagamento date,status text DEFAULT 'pendente',pago_registrado_em timestamptz,substituida_acordo_id uuid);`);
    pg(readFileSync('drizzle/migrations/0032_desconto_antecipacao_cliente.sql','utf8'));
  },30000);
  afterAll(() => {
    if (dir && existsSync(join(dir,'data','postmaster.pid'))) execFileSync('runuser',['-u','nobody','--',realpathSync('/usr/bin/pg_ctl'),'-D',join(dir,'data'),'-m','immediate','-w','stop'],{stdio:'pipe'});
    if (dir) rmSync(dir,{recursive:true,force:true});
  });
  const fixture = `BEGIN; SELECT set_config('request.jwt.claim.sub','${owner}',true);
    INSERT INTO clientes(id,user_id,antecipacao_ativa) VALUES('${id}','${owner}',true);
    INSERT INTO emprestimos(id,user_id,cliente_id) VALUES('${id}','${owner}','${id}');
    INSERT INTO cobrancas_juros(id,user_id,emprestimo_id,data_vencimento) VALUES('${id}','${owner}','${id}',current_date+7);`;
  const call = (value=95, paid=0, discount=true, date='current_date') => `PERFORM registrar_juros_com_antecipacao('${id}',${value},${paid},${date},${discount});`;
  const reject = (change: string, action=call()) => expect(pg(fixture+change+`DO $$ BEGIN BEGIN ${action} RAISE EXCEPTION 'ACEITOU'; EXCEPTION WHEN OTHERS THEN IF SQLERRM='ACEITOU' THEN RAISE; END IF; END; IF (SELECT valor_pago FROM cobrancas_juros WHERE id='${id}') IS NOT NULL THEN RAISE EXCEPTION 'ALTEROU'; END IF; END $$; ROLLBACK;`)).toContain('ROLLBACK');
  it('95 recebidos e 5 desconto quita, sem registrar 100 como recebido', () => expect(pg(fixture+`DO $$ BEGIN ${call()} IF NOT EXISTS(SELECT 1 FROM cobrancas_juros WHERE valor_pago=95 AND desconto_antecipacao=5 AND status='pago' AND data_pagamento=current_date) THEN RAISE EXCEPTION 'INCORRETO'; END IF; END $$; ROLLBACK;`)).toContain('ROLLBACK'));
  it('parcial continua aberto; saldo completa sem duplicar', () => expect(pg(fixture+`DO $$ BEGIN ${call(40,0,false)} IF (SELECT data_pagamento FROM cobrancas_juros) IS NOT NULL THEN RAISE EXCEPTION 'FECHOU'; END IF; ${call(95,40,true)} IF (SELECT valor_pago FROM cobrancas_juros)<>95 THEN RAISE EXCEPTION 'DUPLICOU'; END IF; END $$; ROLLBACK;`)).toContain('ROLLBACK'));
  it('recusa desconto a 1 dia',()=>reject('UPDATE cobrancas_juros SET data_vencimento=current_date+1;'));
  it('recusa incentivo desativado',()=>reject('UPDATE clientes SET antecipacao_ativa=false;'));
  it('recusa desconto sem completar o pagamento',()=>reject('',call(90)));
  it('recusa data futura',()=>reject('',call(95,0,true,'current_date+1')));
  it('recusa pagamento desatualizado',()=>reject('',call(95,10)));
  it('recusa outro credor',()=>reject("SELECT set_config('request.jwt.claim.sub','cccccccc-cccc-4ccc-8ccc-cccccccccccc',true);"));
  it('recusa anônimo',()=>reject("SELECT set_config('request.jwt.claim.sub','',true);"));
  it('recusa contrato renegociado',()=>reject('UPDATE emprestimos SET renegociado_em=now();'));
  it('preserva atraso por blocos: 4 dias, 2 blocos de 50',()=>expect(pg(fixture+`UPDATE cobrancas_juros SET data_vencimento=current_date-4; DO $$ BEGIN ${call(150,0,false)} IF (SELECT data_pagamento FROM cobrancas_juros) IS NOT NULL THEN RAISE EXCEPTION 'FECHOU'; END IF; ${call(200,150,false)} IF (SELECT status FROM cobrancas_juros)<>'pago' THEN RAISE EXCEPTION 'NAO FECHOU'; END IF; END $$; ROLLBACK;`)).toContain('ROLLBACK'));
});
