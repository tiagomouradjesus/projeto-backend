const mysql2 = require('mysql2');
const { Sequelize } = require('sequelize');
const { mysql } = require('./env');

let sequelize;

function getSequelize() {
  if (sequelize) {
    return sequelize;
  }

  const missingVariables = [
    ['MYSQL_HOST', mysql.host],
    ['MYSQL_DATABASE', mysql.database],
    ['MYSQL_USER', mysql.username],
    ['MYSQL_PASSWORD', mysql.password]
  ]
    .filter(([, value]) => value === undefined || value === '')
    .map(([name]) => name);

  if (missingVariables.length > 0) {
    throw new Error(
      `Missing required MySQL environment variables: ${missingVariables.join(', ')}.`
    );
  }

  if (!Number.isInteger(mysql.port) || mysql.port < 1 || mysql.port > 65535) {
    throw new Error('MYSQL_PORT must be an integer between 1 and 65535.');
  }

  sequelize = new Sequelize(mysql.database, mysql.username, mysql.password, {
    host: mysql.host,
    port: mysql.port,
    dialect: 'mysql',
    dialectModule: mysql2,
    logging: false
  });

  return sequelize;
}

async function connectDatabase() {
  const connection = getSequelize();
  await connection.authenticate();
  return connection;
}

module.exports = { connectDatabase, getSequelize };
