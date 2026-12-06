const { HttpError } = require('./util');

// Serviços oferecidos. Regra: todo atendimento inclui BANHO; os demais são adicionais.
const SERVICOS = ['Banho', 'Tosa', 'Tosa higiênica', 'Hidratação', 'Limpeza de ouvidos', 'Banho terapêutico'];

const norm = (s) => String(s).trim().toLowerCase();

// Aceita array ou texto separado por vírgula. Devolve o texto canônico ("Banho, Tosa").
function validarServicos(entrada) {
  let lista = entrada;
  if (typeof lista === 'string') lista = lista.split(',');
  if (!Array.isArray(lista) || !lista.length) {
    throw new HttpError(400, 'Selecione os serviços. O banho é obrigatório em todo atendimento.');
  }
  const escolhidos = new Set();
  for (const item of lista) {
    const t = norm(item);
    if (!t) continue;
    const achado = SERVICOS.find((s) => norm(s) === t);
    if (!achado) throw new HttpError(400, `Serviço inválido: "${item}".`);
    escolhidos.add(achado);
  }
  if (!escolhidos.has('Banho')) {
    throw new HttpError(400, 'Todo atendimento deve incluir banho. Os demais serviços são adicionais.');
  }
  return SERVICOS.filter((s) => escolhidos.has(s)).join(', ');
}

module.exports = { SERVICOS, validarServicos };
