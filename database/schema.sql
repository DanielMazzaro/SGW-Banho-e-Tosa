-- =====================================================================
-- Banho e Tosa - Esquema do banco de dados (MySQL 5.7+ / 8.x)
-- Script idempotente: pode ser executado mais de uma vez sem perder dados.
--
-- Regras de integridade:
--  * Nenhuma chave estrangeira usa ON DELETE CASCADE: historico de
--    atendimentos e movimentacoes financeiras nunca e apagado em cascata.
--  * Cadastros com historico sao DESATIVADOS (coluna ativo), nao excluidos.
-- =====================================================================

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------
-- Clientes (tutores). O registro especial "Desconhecido" (especial = 1)
-- representa pets sem tutor identificado.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clientes (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nome          VARCHAR(150) NOT NULL,
  telefone      VARCHAR(20)  NULL,
  endereco      VARCHAR(255) NULL,
  observacoes   TEXT         NULL,
  especial      TINYINT(1)   NOT NULL DEFAULT 0,
  ativo         TINYINT(1)   NOT NULL DEFAULT 1,
  criado_em     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_clientes_nome (nome),
  KEY idx_clientes_especial (especial)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Pets (elemento central do sistema). Todo pet pertence a um cliente.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pets (
  id                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  cliente_id            INT UNSIGNED NOT NULL,
  nome                  VARCHAR(100) NOT NULL,
  especie               VARCHAR(50)  NULL,
  raca                  VARCHAR(80)  NULL,
  sexo                  ENUM('macho','femea') NULL,
  data_nascimento       DATE         NULL,
  idade_aproximada      VARCHAR(40)  NULL,
  porte                 ENUM('pequeno','medio','grande','gigante') NULL,
  informacoes_adicionais TEXT        NULL,
  observacoes           TEXT         NULL,
  ativo                 TINYINT(1)   NOT NULL DEFAULT 1,
  criado_em             TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_pets_nome (nome),
  KEY idx_pets_cliente (cliente_id),
  CONSTRAINT fk_pets_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Agendamentos: nenhum campo alem do id e obrigatorio.
-- status: agendado | em_andamento | concluido | cancelado | desmarcado
-- presente: marcacao feita pela equipe na lista "Pets do dia".
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS agendamentos (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  pet_id           INT UNSIGNED NULL,
  cliente_id       INT UNSIGNED NULL,
  data_agendamento DATE         NULL,
  horario          TIME         NULL,
  servico          VARCHAR(120) NULL,
  observacoes      TEXT         NULL,
  status           ENUM('agendado','em_andamento','concluido','cancelado','desmarcado') NOT NULL DEFAULT 'agendado',
  presente         TINYINT(1)   NOT NULL DEFAULT 0,
  criado_em        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_agend_data (data_agendamento, horario),
  KEY idx_agend_pet (pet_id),
  KEY idx_agend_status (status),
  CONSTRAINT fk_agend_pet FOREIGN KEY (pet_id) REFERENCES pets (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_agend_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Atendimentos (historico por pet). cliente_id guarda o tutor no momento
-- do atendimento. agendamento_id e unico: um agendamento gera no maximo
-- um atendimento.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS atendimentos (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  pet_id         INT UNSIGNED NOT NULL,
  cliente_id     INT UNSIGNED NULL,
  agendamento_id INT UNSIGNED NULL,
  servico        VARCHAR(120) NULL,
  observacoes    TEXT         NULL,
  status         ENUM('em_andamento','concluido','cancelado') NOT NULL DEFAULT 'em_andamento',
  inicio_em      DATETIME     NOT NULL,
  fim_em         DATETIME     NULL,
  criado_em      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_atend_agendamento (agendamento_id),
  KEY idx_atend_pet (pet_id, inicio_em),
  KEY idx_atend_status (status),
  CONSTRAINT fk_atend_pet FOREIGN KEY (pet_id) REFERENCES pets (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_atend_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_atend_agend FOREIGN KEY (agendamento_id) REFERENCES agendamentos (id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Pacotes de servicos. Servicos utilizados = linhas em pacote_consumos
-- (nunca um contador manual, para evitar divergencias).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pacotes (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  cliente_id       INT UNSIGNED NOT NULL,
  pet_id           INT UNSIGNED NOT NULL,
  nome             VARCHAR(120) NOT NULL,
  quantidade_total INT          NOT NULL,
  data_contratacao DATE         NOT NULL,
  data_vencimento  DATE         NULL,
  valor            DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  observacoes      TEXT         NULL,
  cancelado        TINYINT(1)   NOT NULL DEFAULT 0,
  criado_em        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_pacotes_pet (pet_id),
  KEY idx_pacotes_cliente (cliente_id),
  KEY idx_pacotes_venc (data_vencimento),
  CONSTRAINT fk_pacotes_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_pacotes_pet FOREIGN KEY (pet_id) REFERENCES pets (id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Consumo de pacotes. atendimento_id UNICO: um atendimento nao pode
-- consumir mais de um servico de pacote (nem o mesmo duas vezes).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pacote_consumos (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  pacote_id      INT UNSIGNED NOT NULL,
  atendimento_id INT UNSIGNED NOT NULL,
  consumido_em   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_consumo_atendimento (atendimento_id),
  KEY idx_consumo_pacote (pacote_id),
  CONSTRAINT fk_consumo_pacote FOREIGN KEY (pacote_id) REFERENCES pacotes (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_consumo_atend FOREIGN KEY (atendimento_id) REFERENCES atendimentos (id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Receitas (somente receitas: nao existe modulo de despesas).
-- status: pago | a_receber. pacote_id UNICO: um pacote gera no maximo
-- uma receita, o que impede duplicidade.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS receitas (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  descricao      VARCHAR(200) NOT NULL,
  cliente_id     INT UNSIGNED NULL,
  pet_id         INT UNSIGNED NULL,
  pacote_id      INT UNSIGNED NULL,
  valor          DECIMAL(10,2) NOT NULL,
  data_registro  DATE         NOT NULL,
  data_prevista  DATE         NULL,
  data_pagamento DATE         NULL,
  status         ENUM('pago','a_receber') NOT NULL DEFAULT 'a_receber',
  observacoes    TEXT         NULL,
  criado_em      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_receita_pacote (pacote_id),
  KEY idx_receitas_status (status),
  KEY idx_receitas_cliente (cliente_id),
  KEY idx_receitas_pet (pet_id),
  CONSTRAINT fk_receitas_cliente FOREIGN KEY (cliente_id) REFERENCES clientes (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_receitas_pet FOREIGN KEY (pet_id) REFERENCES pets (id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_receitas_pacote FOREIGN KEY (pacote_id) REFERENCES pacotes (id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- Dado inicial obrigatorio: cliente especial "Desconhecido".
-- (nao e um dado ficticio: e o cadastro exigido pelo sistema)
-- ---------------------------------------------------------------------
INSERT INTO clientes (nome, observacoes, especial)
SELECT 'Desconhecido', 'Cadastro especial para pets cujo tutor nao foi identificado.', 1
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM clientes WHERE especial = 1);

-- ---------------------------------------------------------------------
-- v2: fechamentos financeiros (somente atendimentos COMUNS; pacotes ficam de fora).
-- Uma semana que atravessa dois meses vira dois segmentos (um por mes), de
-- modo que cada atendimento conta no mes da data em que foi realizado.
-- Chaves UNIQUE impedem fechamentos duplicados; registros nunca sao apagados.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fechamentos_semanais (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  semana_inicio  DATE         NOT NULL,            -- segunda-feira da semana
  periodo_inicio DATE         NOT NULL,            -- inicio do segmento (dentro de um unico mes)
  periodo_fim    DATE         NOT NULL,            -- fim do segmento
  mes_ref        CHAR(7)      NOT NULL,            -- AAAA-MM
  total          DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  quantidade     INT          NOT NULL DEFAULT 0,
  fechado_em     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fech_sem_periodo (periodo_inicio),
  KEY idx_fech_sem_mes (mes_ref)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fechamentos_mensais (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  mes_ref     CHAR(7)      NOT NULL,                -- AAAA-MM
  total       DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  quantidade  INT          NOT NULL DEFAULT 0,
  fechado_em  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fech_mes (mes_ref)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- v3: ciclos mensais dos pacotes. Cada pacote renova sozinho a cada mes
-- (data de inicio + 1 mes). O pagamento e controlado POR CICLO: ao renovar,
-- nasce um novo ciclo "nao pago"; os ciclos anteriores continuam guardados
-- (historico de pagamentos e valores a receber em atraso).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pacote_ciclos (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  pacote_id      INT UNSIGNED NOT NULL,
  numero         INT          NOT NULL,             -- 0 = primeiro ciclo
  inicio         DATE         NOT NULL,
  fim            DATE         NOT NULL,             -- ultimo dia do ciclo (inicio + 1 mes - 1 dia)
  valor_base     DECIMAL(10,2) NOT NULL,            -- preco do pacote no ciclo
  pago           TINYINT(1)   NOT NULL DEFAULT 0,
  data_pagamento DATE         NULL,
  valor_pago     DECIMAL(10,2) NULL,                -- valor efetivamente cobrado (inclui banho extra)
  criado_em      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ciclo_numero (pacote_id, numero),
  UNIQUE KEY uq_ciclo_inicio (pacote_id, inicio),
  KEY idx_ciclo_pago (pago),
  CONSTRAINT fk_ciclo_pacote FOREIGN KEY (pacote_id) REFERENCES pacotes (id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
