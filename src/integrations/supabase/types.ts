export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.15"
  }
  public: {
    Tables: {
      acessos_cliente: {
        Row: {
          bloqueado_ate: string | null
          cliente_id: string
          cliente_user_id: string | null
          codigo: string | null
          created_at: string
          id: string
          link_token: string
          revogado_em: string | null
          tentativas_falhas: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bloqueado_ate?: string | null
          cliente_id: string
          cliente_user_id?: string | null
          codigo?: string | null
          created_at?: string
          id?: string
          link_token: string
          revogado_em?: string | null
          tentativas_falhas?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          bloqueado_ate?: string | null
          cliente_id?: string
          cliente_user_id?: string | null
          codigo?: string | null
          created_at?: string
          id?: string
          link_token?: string
          revogado_em?: string | null
          tentativas_falhas?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "acessos_cliente_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: true
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      acordo_origens: {
        Row: {
          acordo_id: string
          capital_socio: number | null
          emprestimo_id: string
          juros_abertos: number
          principal: number
          socio_id: string | null
          taxa_socio: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acordo_id: string
          capital_socio?: number | null
          emprestimo_id: string
          juros_abertos: number
          principal: number
          socio_id?: string | null
          taxa_socio?: number | null
          user_id: string
        }
        Update: {
          acordo_id?: string
          capital_socio?: number | null
          emprestimo_id?: string
          juros_abertos?: number
          principal?: number
          socio_id?: string | null
          taxa_socio?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "acordo_origens_acordo_id_fkey"
            columns: ["acordo_id"]
            isOneToOne: false
            referencedRelation: "acordos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acordo_origens_emprestimo_id_fkey"
            columns: ["emprestimo_id"]
            isOneToOne: true
            referencedRelation: "emprestimos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acordo_origens_socio_id_fkey"
            columns: ["socio_id"]
            isOneToOne: false
            referencedRelation: "socios"
            referencedColumns: ["id"]
          },
        ]
      }
      acordo_parcelas: {
        Row: {
          acordo_id: string
          amortizacao: number
          id: string
          juros: number
          numero: number
          saldo_inicial: number
          user_id: string
          valor_pago: number
          vencimento: string
        }
        ComputedFields: never
        Insert: {
          acordo_id: string
          amortizacao: number
          id?: string
          juros: number
          numero: number
          saldo_inicial: number
          user_id: string
          valor_pago?: number
          vencimento: string
        }
        Update: {
          acordo_id?: string
          amortizacao?: number
          id?: string
          juros?: number
          numero?: number
          saldo_inicial?: number
          user_id?: string
          valor_pago?: number
          vencimento?: string
        }
        Relationships: [
          {
            foreignKeyName: "acordo_parcelas_acordo_id_fkey"
            columns: ["acordo_id"]
            isOneToOne: false
            referencedRelation: "acordos"
            referencedColumns: ["id"]
          },
        ]
      }
      acordo_recebimentos: {
        Row: {
          chave: string
          created_at: string
          data_pagamento: string
          id: string
          parcela_id: string
          user_id: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          chave: string
          created_at?: string
          data_pagamento: string
          id?: string
          parcela_id: string
          user_id: string
          valor: number
        }
        Update: {
          chave?: string
          created_at?: string
          data_pagamento?: string
          id?: string
          parcela_id?: string
          user_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "acordo_recebimentos_parcela_id_fkey"
            columns: ["parcela_id"]
            isOneToOne: false
            referencedRelation: "acordo_parcelas"
            referencedColumns: ["id"]
          },
        ]
      }
      acordos: {
        Row: {
          chave: string
          created_at: string
          emprestimo_id: string
          id: string
          juros_abertos_origem: number
          montante: number
          motivo: string
          primeiro_vencimento: string
          principal_origem: number
          quantidade: number
          status: string
          taxa_mensal: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chave: string
          created_at?: string
          emprestimo_id: string
          id?: string
          juros_abertos_origem: number
          montante: number
          motivo: string
          primeiro_vencimento: string
          principal_origem: number
          quantidade: number
          status?: string
          taxa_mensal: number
          user_id: string
        }
        Update: {
          chave?: string
          created_at?: string
          emprestimo_id?: string
          id?: string
          juros_abertos_origem?: number
          montante?: number
          motivo?: string
          primeiro_vencimento?: string
          principal_origem?: number
          quantidade?: number
          status?: string
          taxa_mensal?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "acordos_emprestimo_id_fkey"
            columns: ["emprestimo_id"]
            isOneToOne: true
            referencedRelation: "emprestimos"
            referencedColumns: ["id"]
          },
        ]
      }
      amortizacao_historico: {
        Row: {
          alterado_por: string | null
          anterior: boolean
          created_at: string
          emprestimo_id: string
          id: string
          novo: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          alterado_por?: string | null
          anterior: boolean
          created_at?: string
          emprestimo_id: string
          id?: string
          novo: boolean
          user_id: string
        }
        Update: {
          alterado_por?: string | null
          anterior?: boolean
          created_at?: string
          emprestimo_id?: string
          id?: string
          novo?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "amortizacao_historico_emprestimo_id_fkey"
            columns: ["emprestimo_id"]
            isOneToOne: false
            referencedRelation: "emprestimos"
            referencedColumns: ["id"]
          },
        ]
      }
      capital_disponivel: {
        Row: {
          created_at: string
          credor_user_id: string
          data_disponivel: string
          id: string
          observacao: string | null
          socio_id: string
          socio_user_id: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credor_user_id: string
          data_disponivel: string
          id?: string
          observacao?: string | null
          socio_id: string
          socio_user_id: string
          valor: number
        }
        Update: {
          created_at?: string
          credor_user_id?: string
          data_disponivel?: string
          id?: string
          observacao?: string | null
          socio_id?: string
          socio_user_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "capital_disponivel_socio_id_fkey"
            columns: ["socio_id"]
            isOneToOne: false
            referencedRelation: "socios"
            referencedColumns: ["id"]
          },
        ]
      }
      clientes: {
        Row: {
          antecipacao_ativa: boolean
          antecipacao_desconto: number
          antecipacao_dias: number
          cpf: string | null
          created_at: string
          id: string
          nome: string
          observacoes: string | null
          telefone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          antecipacao_ativa?: boolean
          antecipacao_desconto?: number
          antecipacao_dias?: number
          cpf?: string | null
          created_at?: string
          id?: string
          nome: string
          observacoes?: string | null
          telefone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          antecipacao_ativa?: boolean
          antecipacao_desconto?: number
          antecipacao_dias?: number
          cpf?: string | null
          created_at?: string
          id?: string
          nome?: string
          observacoes?: string | null
          telefone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      cobrancas_juros: {
        Row: {
          created_at: string
          data_pagamento: string | null
          data_vencimento: string
          desconto_antecipacao: number
          emprestimo_id: string
          id: string
          mes_referencia: string
          pago_registrado_em: string | null
          status: string
          substituida_acordo_id: string | null
          updated_at: string
          user_id: string
          valor_pago: number | null
          valor_previsto: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_pagamento?: string | null
          data_vencimento: string
          desconto_antecipacao?: number
          emprestimo_id: string
          id?: string
          mes_referencia: string
          pago_registrado_em?: string | null
          status?: string
          substituida_acordo_id?: string | null
          updated_at?: string
          user_id: string
          valor_pago?: number | null
          valor_previsto: number
        }
        Update: {
          created_at?: string
          data_pagamento?: string | null
          data_vencimento?: string
          desconto_antecipacao?: number
          emprestimo_id?: string
          id?: string
          mes_referencia?: string
          pago_registrado_em?: string | null
          status?: string
          substituida_acordo_id?: string | null
          updated_at?: string
          user_id?: string
          valor_pago?: number | null
          valor_previsto?: number
        }
        Relationships: [
          {
            foreignKeyName: "cobrancas_juros_emprestimo_id_fkey"
            columns: ["emprestimo_id"]
            isOneToOne: false
            referencedRelation: "emprestimos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobrancas_juros_substituida_acordo_id_fkey"
            columns: ["substituida_acordo_id"]
            isOneToOne: false
            referencedRelation: "acordos"
            referencedColumns: ["id"]
          },
        ]
      }
      comprovantes_pagamento: {
        Row: {
          caminho: string
          cliente_id: string
          cobranca_id: string | null
          created_at: string
          dados_lidos: Json | null
          data_pagamento: string
          emprestimo_id: string
          forma: string
          id: string
          motivo_recusa: string | null
          nome_arquivo: string
          pagamento_id: string | null
          revisado_em: string | null
          status: string
          user_id: string
          valor_amortizacao: number
          valor_juros: number
          confirmar_amortizacao_avulsa: string | null
        }
        ComputedFields: "confirmar_amortizacao_avulsa"
        Insert: {
          caminho: string
          cliente_id: string
          cobranca_id?: string | null
          created_at?: string
          dados_lidos?: Json | null
          data_pagamento: string
          emprestimo_id: string
          forma: string
          id?: string
          motivo_recusa?: string | null
          nome_arquivo: string
          pagamento_id?: string | null
          revisado_em?: string | null
          status?: string
          user_id: string
          valor_amortizacao?: number
          valor_juros?: number
        }
        Update: {
          caminho?: string
          cliente_id?: string
          cobranca_id?: string | null
          created_at?: string
          dados_lidos?: Json | null
          data_pagamento?: string
          emprestimo_id?: string
          forma?: string
          id?: string
          motivo_recusa?: string | null
          nome_arquivo?: string
          pagamento_id?: string | null
          revisado_em?: string | null
          status?: string
          user_id?: string
          valor_amortizacao?: number
          valor_juros?: number
        }
        Relationships: [
          {
            foreignKeyName: "comprovantes_pagamento_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comprovantes_pagamento_cobranca_id_fkey"
            columns: ["cobranca_id"]
            isOneToOne: false
            referencedRelation: "cobrancas_juros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comprovantes_pagamento_emprestimo_id_fkey"
            columns: ["emprestimo_id"]
            isOneToOne: false
            referencedRelation: "emprestimos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comprovantes_pagamento_pagamento_id_fkey"
            columns: ["pagamento_id"]
            isOneToOne: false
            referencedRelation: "pagamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      credor_perfil: {
        Row: {
          chave_pix: string | null
          cidade: string | null
          cpf: string
          dia_vencimento_padrao: number | null
          email: string | null
          endereco: string | null
          nome: string
          rg: string | null
          taxa_padrao: number | null
          telefone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chave_pix?: string | null
          cidade?: string | null
          cpf: string
          dia_vencimento_padrao?: number | null
          email?: string | null
          endereco?: string | null
          nome: string
          rg?: string | null
          taxa_padrao?: number | null
          telefone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          chave_pix?: string | null
          cidade?: string | null
          cpf?: string
          dia_vencimento_padrao?: number | null
          email?: string | null
          endereco?: string | null
          nome?: string
          rg?: string | null
          taxa_padrao?: number | null
          telefone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      documentos: {
        Row: {
          caminho: string
          cliente_id: string
          created_at: string
          emprestimo_id: string | null
          id: string
          nome_arquivo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          caminho: string
          cliente_id: string
          created_at?: string
          emprestimo_id?: string | null
          id?: string
          nome_arquivo: string
          user_id: string
        }
        Update: {
          caminho?: string
          cliente_id?: string
          created_at?: string
          emprestimo_id?: string | null
          id?: string
          nome_arquivo?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "documentos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_emprestimo_id_fkey"
            columns: ["emprestimo_id"]
            isOneToOne: false
            referencedRelation: "emprestimos"
            referencedColumns: ["id"]
          },
        ]
      }
      emprestimos: {
        Row: {
          amortizacao_habilitada: boolean
          amortizacao_minimo: number | null
          amortizacao_minimo_tipo: string | null
          amortizacao_modo: string
          base_juros: string | null
          bonus_indicacao_pago_em: string | null
          cliente_final: string | null
          cliente_id: string
          created_at: string
          data_emprestimo: string
          data_quitacao: string | null
          data_vencimento: string | null
          dia_vencimento: number
          id: string
          indicador_cliente_id: string | null
          juros_atraso_cada_dias: number
          juros_diario: number
          observacoes: string | null
          renegociado_em: string | null
          repasse: boolean
          socio_id: string | null
          status: string
          taxa_juros_mensal: number
          taxa_socio: number | null
          tipo_participacao_socio: string | null
          updated_at: string
          user_id: string
          valor_principal: number
        }
        ComputedFields: never
        Insert: {
          amortizacao_habilitada?: boolean
          amortizacao_minimo?: number | null
          amortizacao_minimo_tipo?: string | null
          amortizacao_modo?: string
          base_juros?: string | null
          bonus_indicacao_pago_em?: string | null
          cliente_final?: string | null
          cliente_id: string
          created_at?: string
          data_emprestimo: string
          data_quitacao?: string | null
          data_vencimento?: string | null
          dia_vencimento?: number
          id?: string
          indicador_cliente_id?: string | null
          juros_atraso_cada_dias?: number
          juros_diario?: number
          observacoes?: string | null
          renegociado_em?: string | null
          repasse?: boolean
          socio_id?: string | null
          status?: string
          taxa_juros_mensal: number
          taxa_socio?: number | null
          tipo_participacao_socio?: string | null
          updated_at?: string
          user_id: string
          valor_principal: number
        }
        Update: {
          amortizacao_habilitada?: boolean
          amortizacao_minimo?: number | null
          amortizacao_minimo_tipo?: string | null
          amortizacao_modo?: string
          base_juros?: string | null
          bonus_indicacao_pago_em?: string | null
          cliente_final?: string | null
          cliente_id?: string
          created_at?: string
          data_emprestimo?: string
          data_quitacao?: string | null
          data_vencimento?: string | null
          dia_vencimento?: number
          id?: string
          indicador_cliente_id?: string | null
          juros_atraso_cada_dias?: number
          juros_diario?: number
          observacoes?: string | null
          renegociado_em?: string | null
          repasse?: boolean
          socio_id?: string | null
          status?: string
          taxa_juros_mensal?: number
          taxa_socio?: number | null
          tipo_participacao_socio?: string | null
          updated_at?: string
          user_id?: string
          valor_principal?: number
        }
        Relationships: [
          {
            foreignKeyName: "emprestimos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emprestimos_indicador_cliente_id_fkey"
            columns: ["indicador_cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emprestimos_socio_id_fkey"
            columns: ["socio_id"]
            isOneToOne: false
            referencedRelation: "socios"
            referencedColumns: ["id"]
          },
        ]
      }
      formalizacao_eventos: {
        Row: {
          ator: string
          created_at: string
          descricao: string
          formalizacao_id: string
          id: string
          ip: string | null
          tipo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ator: string
          created_at?: string
          descricao: string
          formalizacao_id: string
          id?: string
          ip?: string | null
          tipo: string
          user_id: string
        }
        Update: {
          ator?: string
          created_at?: string
          descricao?: string
          formalizacao_id?: string
          id?: string
          ip?: string | null
          tipo?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "formalizacao_eventos_formalizacao_id_fkey"
            columns: ["formalizacao_id"]
            isOneToOne: false
            referencedRelation: "formalizacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      formalizacoes: {
        Row: {
          anexos: string[]
          base_juros: string | null
          cliente: NonNullable<Json>
          cliente_id: string | null
          condicoes: string | null
          created_at: string
          credor: NonNullable<Json>
          data_inicio: string
          data_vencimento: string
          dia_vencimento: number
          emprestimo_id: string | null
          expira_em: string
          id: string
          local_emissao: string | null
          localizacao: Json | null
          motivo_rejeicao: string | null
          pdf_cliente_assinado: string | null
          pdf_final: string | null
          pdf_gerado: string | null
          periodicidade: string
          status: string
          taxa_juros_mensal: number
          token_hash: string
          updated_at: string
          user_id: string
          valor_principal: number
        }
        ComputedFields: never
        Insert: {
          anexos?: string[]
          base_juros?: string | null
          cliente?: NonNullable<Json>
          cliente_id?: string | null
          condicoes?: string | null
          created_at?: string
          credor: NonNullable<Json>
          data_inicio: string
          data_vencimento: string
          dia_vencimento?: number
          emprestimo_id?: string | null
          expira_em: string
          id?: string
          local_emissao?: string | null
          localizacao?: Json | null
          motivo_rejeicao?: string | null
          pdf_cliente_assinado?: string | null
          pdf_final?: string | null
          pdf_gerado?: string | null
          periodicidade?: string
          status?: string
          taxa_juros_mensal: number
          token_hash: string
          updated_at?: string
          user_id: string
          valor_principal: number
        }
        Update: {
          anexos?: string[]
          base_juros?: string | null
          cliente?: NonNullable<Json>
          cliente_id?: string | null
          condicoes?: string | null
          created_at?: string
          credor?: NonNullable<Json>
          data_inicio?: string
          data_vencimento?: string
          dia_vencimento?: number
          emprestimo_id?: string | null
          expira_em?: string
          id?: string
          local_emissao?: string | null
          localizacao?: Json | null
          motivo_rejeicao?: string | null
          pdf_cliente_assinado?: string | null
          pdf_final?: string | null
          pdf_gerado?: string | null
          periodicidade?: string
          status?: string
          taxa_juros_mensal?: number
          token_hash?: string
          updated_at?: string
          user_id?: string
          valor_principal?: number
        }
        Relationships: []
      }
      opcoes_cliente: {
        Row: {
          antecipacao: boolean
          cliente_id: string | null
          created_at: string
          emprestimo_id: string | null
          id: string
          informar_pagamento_juros: boolean
          pagamento_parcial: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          antecipacao?: boolean
          cliente_id?: string | null
          created_at?: string
          emprestimo_id?: string | null
          id?: string
          informar_pagamento_juros?: boolean
          pagamento_parcial?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          antecipacao?: boolean
          cliente_id?: string | null
          created_at?: string
          emprestimo_id?: string | null
          id?: string
          informar_pagamento_juros?: boolean
          pagamento_parcial?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "opcoes_cliente_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opcoes_cliente_emprestimo_id_fkey"
            columns: ["emprestimo_id"]
            isOneToOne: false
            referencedRelation: "emprestimos"
            referencedColumns: ["id"]
          },
        ]
      }
      pagamento_partes: {
        Row: {
          cobranca_id: string | null
          created_at: string
          emprestimo_id: string
          id: string
          mes_referencia: string | null
          pagamento_id: string
          tipo: string
          user_id: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          cobranca_id?: string | null
          created_at?: string
          emprestimo_id: string
          id?: string
          mes_referencia?: string | null
          pagamento_id: string
          tipo: string
          user_id: string
          valor: number
        }
        Update: {
          cobranca_id?: string | null
          created_at?: string
          emprestimo_id?: string
          id?: string
          mes_referencia?: string | null
          pagamento_id?: string
          tipo?: string
          user_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "pagamento_partes_cobranca_id_fkey"
            columns: ["cobranca_id"]
            isOneToOne: false
            referencedRelation: "cobrancas_juros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagamento_partes_emprestimo_id_fkey"
            columns: ["emprestimo_id"]
            isOneToOne: false
            referencedRelation: "emprestimos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagamento_partes_pagamento_id_fkey"
            columns: ["pagamento_id"]
            isOneToOne: false
            referencedRelation: "pagamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      pagamentos: {
        Row: {
          chave_idempotencia: string | null
          cobranca_id: string | null
          created_at: string
          data_pagamento: string
          emprestimo_id: string
          escolha_explicita: boolean
          estorno_de: string | null
          id: string
          observacao: string | null
          user_id: string
          valor_desconto: number
          valor_total: number
        }
        ComputedFields: never
        Insert: {
          chave_idempotencia?: string | null
          cobranca_id?: string | null
          created_at?: string
          data_pagamento: string
          emprestimo_id: string
          escolha_explicita?: boolean
          estorno_de?: string | null
          id?: string
          observacao?: string | null
          user_id: string
          valor_desconto?: number
          valor_total: number
        }
        Update: {
          chave_idempotencia?: string | null
          cobranca_id?: string | null
          created_at?: string
          data_pagamento?: string
          emprestimo_id?: string
          escolha_explicita?: boolean
          estorno_de?: string | null
          id?: string
          observacao?: string | null
          user_id?: string
          valor_desconto?: number
          valor_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "pagamentos_cobranca_id_fkey"
            columns: ["cobranca_id"]
            isOneToOne: false
            referencedRelation: "cobrancas_juros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagamentos_emprestimo_id_fkey"
            columns: ["emprestimo_id"]
            isOneToOne: false
            referencedRelation: "emprestimos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagamentos_estorno_de_fkey"
            columns: ["estorno_de"]
            isOneToOne: true
            referencedRelation: "pagamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      quitacoes: {
        Row: {
          created_at: string
          data_quitacao: string
          emprestimo_id: string
          id: string
          user_id: string
          valor_principal_pago: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_quitacao: string
          emprestimo_id: string
          id?: string
          user_id: string
          valor_principal_pago: number
        }
        Update: {
          created_at?: string
          data_quitacao?: string
          emprestimo_id?: string
          id?: string
          user_id?: string
          valor_principal_pago?: number
        }
        Relationships: [
          {
            foreignKeyName: "quitacoes_emprestimo_id_fkey"
            columns: ["emprestimo_id"]
            isOneToOne: false
            referencedRelation: "emprestimos"
            referencedColumns: ["id"]
          },
        ]
      }
      socio_capital_origem: {
        Row: {
          emprestimo_id: string
          id: string
          socio_id: string
          taxa_socio: number
          tipo_participacao: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          emprestimo_id: string
          id?: string
          socio_id: string
          taxa_socio: number
          tipo_participacao?: string | null
          user_id: string
        }
        Update: {
          emprestimo_id?: string
          id?: string
          socio_id?: string
          taxa_socio?: number
          tipo_participacao?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "socio_capital_origem_emprestimo_id_fkey"
            columns: ["emprestimo_id"]
            isOneToOne: false
            referencedRelation: "emprestimos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "socio_capital_origem_socio_id_fkey"
            columns: ["socio_id"]
            isOneToOne: false
            referencedRelation: "socios"
            referencedColumns: ["id"]
          },
        ]
      }
      socios: {
        Row: {
          convite_token: string
          created_at: string
          id: string
          nome: string
          socio_user_id: string | null
          telefone: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          convite_token?: string
          created_at?: string
          id?: string
          nome: string
          socio_user_id?: string | null
          telefone?: string | null
          user_id: string
        }
        Update: {
          convite_token?: string
          created_at?: string
          id?: string
          nome?: string
          socio_user_id?: string | null
          telefone?: string | null
          user_id?: string
        }
        Relationships: []
      }
      solicitacoes: {
        Row: {
          created_at: string
          id: string
          indicador_cliente_id: string | null
          ip: string | null
          nome: string
          status: string
          telefone: string
          user_id: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          indicador_cliente_id?: string | null
          ip?: string | null
          nome: string
          status?: string
          telefone: string
          user_id: string
          valor: number
        }
        Update: {
          created_at?: string
          id?: string
          indicador_cliente_id?: string | null
          ip?: string | null
          nome?: string
          status?: string
          telefone?: string
          user_id?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "solicitacoes_indicador_cliente_id_fkey"
            columns: ["indicador_cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      confirmar_amortizacao_avulsa: {
        Args: {
          k: Omit<
            Database["public"]["Tables"]["comprovantes_pagamento"]["Row"],
            Database["public"]["Tables"]["comprovantes_pagamento"]["ComputedFields"]
          >
        }
        Returns: string
      }
      confirmar_comprovante: { Args: { _id: string }; Returns: string }
      cpf_valido_sql: { Args: { _cpf: string }; Returns: boolean }
      criar_acordo: {
        Args: {
          _chave: string
          _emprestimo: string
          _juros_esperados: number
          _montante: number
          _motivo: string
          _primeiro: string
          _principal_esperado: number
          _quantidade: number
          _taxa: number
        }
        Returns: string
      }
      criar_acordo_agrupado: {
        Args: {
          _chave: string
          _montante: number
          _motivo: string
          _origens: Json
          _primeiro: string
          _quantidade: number
          _taxa: number
        }
        Returns: string
      }
      editar_datas_emprestimo: {
        Args: { _data: string; _dia: number; _emprestimo: string }
        Returns: undefined
      }
      efetivar_formalizacao: { Args: { _id: string }; Returns: string }
      estornar_pagamento: {
        Args: { _motivo: string; _pagamento_id: string }
        Returns: string
      }
      minimo_amortizacao: {
        Args: { _emprestimo: string; _previsto: number }
        Returns: number
      }
      receber_parcela_acordo: {
        Args: {
          _chave: string
          _data: string
          _parcela: string
          _valor: number
        }
        Returns: string
      }
      recusar_comprovante: {
        Args: { _id: string; _motivo: string }
        Returns: undefined
      }
      registrar_juros_com_antecipacao: {
        Args: {
          _aplicar_desconto?: boolean
          _cobranca: string
          _data: string
          _ja_pago: number
          _valor: number
        }
        Returns: undefined
      }
      registrar_pagamento_partes: {
        Args: {
          _chave: string
          _cobranca_id: string
          _data: string
          _emprestimo_id: string
          _escolha_explicita?: boolean
          _observacao?: string
          _partes: Json
          _valor_recebido: number
        }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
