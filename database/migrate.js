// Migracoes incrementais (v2). Idempotentes: podem rodar a cada inicializacao e
// preservam todos os dados existentes. Nada e apagado; so colunas sao acrescentadas.
async function colunaExiste(conn, tabela, coluna) {
  const [r] = await conn.query(
    `SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`, [tabela, coluna]);
  return r.length > 0;
}
async function indiceExiste(conn, tabela, nome) {
  const [r] = await conn.query(
    `SELECT 1 FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`, [tabela, nome]);
  return r.length > 0;
}
async function fkExiste(conn, tabela, nome) {
  const [r] = await conn.query(
    `SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? AND CONSTRAINT_TYPE = 'FOREIGN KEY'`,
    [tabela, nome]);
  return r.length > 0;
}
// Acrescenta a coluna se faltar; devolve true quando acabou de criar.
async function addColuna(conn, tabela, coluna, ddl) {
  if (await colunaExiste(conn, tabela, coluna)) return false;
  await conn.query(`ALTER TABLE \`${tabela}\` ADD COLUMN \`${coluna}\` ${ddl}`);
  return true;
}

async function migrar(conn) {
  /* ---------- agendamentos: comum x pacote, dados digitados direto ---------- */
  await addColuna(conn, 'agendamentos', 'tipo', "ENUM('comum','pacote') NOT NULL DEFAULT 'comum'");
  await addColuna(conn, 'agendamentos', 'pacote_id', 'INT UNSIGNED NULL');
  const novoSnapshot = await addColuna(conn, 'agendamentos', 'cliente_nome', 'VARCHAR(150) NULL');
  await addColuna(conn, 'agendamentos', 'pet_nome', 'VARCHAR(100) NULL');
  await addColuna(conn, 'agendamentos', 'raca', 'VARCHAR(80) NULL');
  await addColuna(conn, 'agendamentos', 'servicos', 'VARCHAR(255) NULL');
  await addColuna(conn, 'agendamentos', 'preco', 'DECIMAL(10,2) NULL');
  if (!(await fkExiste(conn, 'agendamentos', 'fk_agend_pacote'))) {
    await conn.query(`ALTER TABLE agendamentos ADD CONSTRAINT fk_agend_pacote
      FOREIGN KEY (pacote_id) REFERENCES pacotes (id) ON DELETE RESTRICT ON UPDATE CASCADE`);
  }
  // Um pacote nao pode ter duas sessoes na mesma data (impede duplicidade na geracao automatica).
  if (!(await indiceExiste(conn, 'agendamentos', 'uq_agend_pacote_data'))) {
    await conn.query('ALTER TABLE agendamentos ADD UNIQUE KEY uq_agend_pacote_data (pacote_id, data_agendamento)');
  }
  if (novoSnapshot) {
    // Registros antigos (v1): copia nomes e servicos para os novos campos.
    await conn.query(`UPDATE agendamentos a
      LEFT JOIN pets p ON p.id = a.pet_id
      LEFT JOIN clientes c ON c.id = COALESCE(p.cliente_id, a.cliente_id)
      SET a.pet_nome = p.nome, a.raca = p.raca, a.cliente_nome = c.nome, a.servicos = a.servico`);
  }

  /* ---------- atendimentos (historico): snapshot para nao depender de cadastros ---------- */
  const [[petCol]] = await conn.query(
    `SELECT IS_NULLABLE AS n FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'atendimentos' AND COLUMN_NAME = 'pet_id'`);
  if (petCol && petCol.n === 'NO') await conn.query('ALTER TABLE atendimentos MODIFY pet_id INT UNSIGNED NULL');
  await addColuna(conn, 'atendimentos', 'tipo', "ENUM('comum','pacote') NOT NULL DEFAULT 'comum'");
  await addColuna(conn, 'atendimentos', 'pacote_id', 'INT UNSIGNED NULL');
  const novoAt = await addColuna(conn, 'atendimentos', 'cliente_nome', 'VARCHAR(150) NULL');
  await addColuna(conn, 'atendimentos', 'pet_nome', 'VARCHAR(100) NULL');
  await addColuna(conn, 'atendimentos', 'raca', 'VARCHAR(80) NULL');
  await addColuna(conn, 'atendimentos', 'servicos', 'VARCHAR(255) NULL');
  await addColuna(conn, 'atendimentos', 'preco', 'DECIMAL(10,2) NULL');
  await addColuna(conn, 'atendimentos', 'data_atendimento', 'DATE NULL');
  if (!(await fkExiste(conn, 'atendimentos', 'fk_atend_pacote'))) {
    await conn.query(`ALTER TABLE atendimentos ADD CONSTRAINT fk_atend_pacote
      FOREIGN KEY (pacote_id) REFERENCES pacotes (id) ON DELETE RESTRICT ON UPDATE CASCADE`);
  }
  if (novoAt) {
    await conn.query(`UPDATE atendimentos t
      LEFT JOIN pets p ON p.id = t.pet_id
      LEFT JOIN clientes c ON c.id = t.cliente_id
      SET t.pet_nome = p.nome, t.raca = p.raca, t.cliente_nome = c.nome,
          t.servicos = t.servico, t.data_atendimento = DATE(t.inicio_em)`);
  }

  /* ---------- pacotes: recorrencia e pagamento ---------- */
  await addColuna(conn, 'pacotes', 'frequencia', "ENUM('semanal','quinzenal') NULL");
  await addColuna(conn, 'pacotes', 'dia_semana', 'TINYINT NULL'); // 0 = domingo ... 6 = sabado
  await addColuna(conn, 'pacotes', 'servicos', 'VARCHAR(255) NULL');
  const novoPago = await addColuna(conn, 'pacotes', 'pago', 'TINYINT(1) NOT NULL DEFAULT 0');
  await addColuna(conn, 'pacotes', 'data_pagamento', 'DATE NULL');
  await addColuna(conn, 'pacotes', 'excluido', 'TINYINT(1) NOT NULL DEFAULT 0');
  if (novoPago) {
    // Pacotes antigos que ja tinham receita paga continuam marcados como pagos.
    await conn.query(`UPDATE pacotes pk JOIN receitas r ON r.pacote_id = pk.id AND r.status = 'pago'
      SET pk.pago = 1, pk.data_pagamento = r.data_pagamento`);
  }
  /* ---------- v3: ciclos de pacote e contabilizacao sem duplicidade ---------- */
  await addColuna(conn, 'pacotes', 'encerrado', 'TINYINT(1) NOT NULL DEFAULT 0');
  await addColuna(conn, 'pacotes', 'data_ultima_renovacao', 'DATE NULL');
  const novoFech = await addColuna(conn, 'agendamentos', 'fechamento_id', 'INT UNSIGNED NULL');
  if (!(await fkExiste(conn, 'agendamentos', 'fk_agend_fechamento'))) {
    await conn.query(`ALTER TABLE agendamentos ADD CONSTRAINT fk_agend_fechamento
      FOREIGN KEY (fechamento_id) REFERENCES fechamentos_semanais (id) ON DELETE RESTRICT ON UPDATE CASCADE`);
  }
  if (novoFech) {
    // Fechamentos ja feitos antes desta versao sao preservados como estao: os agendamentos
    // desses periodos ficam marcados como "ja contabilizados" para nunca entrarem duas vezes.
    await conn.query(`UPDATE agendamentos a JOIN fechamentos_semanais f
        ON a.data_agendamento BETWEEN f.periodo_inicio AND f.periodo_fim
      SET a.fechamento_id = f.id
      WHERE a.tipo = 'comum' AND a.status NOT IN ('cancelado','desmarcado') AND a.fechamento_id IS NULL`);
  }
}

module.exports = { migrar };
