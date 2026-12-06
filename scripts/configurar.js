// Primeira execução: pergunta a senha do MySQL, testa a conexão e cria o arquivo .env.
// Chamado automaticamente pelo iniciar.bat. Se o .env já existe, não faz nada.
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) process.exit(0);

const mysql = require('mysql2/promise');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const perguntar = (t) => new Promise((r) => rl.question(t, r));

(async () => {
  console.log('\n=== Configuração inicial (só acontece uma vez) ===');
  console.log('Informe a senha do usuário "root" do MySQL.');
  console.log('Se você usa o XAMPP e nunca definiu senha, apenas aperte Enter.\n');
  for (;;) {
    const senha = await perguntar('Senha do MySQL: ');
    try {
      const c = await mysql.createConnection({ host: 'localhost', port: 3306, user: 'root', password: senha });
      await c.end();
      fs.writeFileSync(
        envPath,
        `PORT=3000\nDB_HOST=localhost\nDB_PORT=3306\nDB_USER=root\nDB_PASSWORD=${senha}\nDB_NAME=banho_tosa\n`
      );
      console.log('\nConexão OK! Configuração salva.\n');
      rl.close();
      return;
    } catch (err) {
      if (err.code === 'ECONNREFUSED') {
        console.log('\nNão consegui falar com o MySQL: ele parece estar desligado.');
        console.log('Ligue o MySQL (no XAMPP, clique em Start no MySQL) e aperte Enter para tentar de novo.');
        await perguntar('');
      } else if (err.code === 'ER_ACCESS_DENIED_ERROR') {
        console.log('\nSenha incorreta. Tente novamente.\n');
      } else {
        console.log(`\nErro: ${err.message}\n`);
      }
    }
  }
})();
