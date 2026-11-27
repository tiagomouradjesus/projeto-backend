# ADR 001: Arquitetura existente da API

- **Status:** Registro retrospectivo da implementação existente
- **Escopo:** Backend da Digital Store

## Contexto

A API precisa expor endpoints HTTP, validar e aplicar regras do catálogo e dos
usuários, e persistir dados relacionais. A implementação existente organiza
essas responsabilidades em módulos e mantém testes sem exigir um banco externo
para cada execução.

## Decisões observadas

### Node.js e Express

O backend é executado em Node.js e usa Express para compor a aplicação HTTP,
registrar middlewares e montar as rotas.

### Sequelize e MySQL

O Sequelize define e acessa os modelos relacionais, usando o dialeto MySQL e o
driver `mysql2`. A conexão é configurada por variáveis de ambiente. O MySQL é o
banco de dados usado pela aplicação.

### Separação por responsabilidade

- **Rotas** associam métodos e caminhos HTTP aos controllers e aplicam
  autenticação onde necessário.
- **Controllers** recebem os dados da requisição, chamam services e formam a
  resposta HTTP.
- **Services** concentram validações e regras de negócio, coordenam o acesso aos
  modelos e preparam os dados retornados.
- **Models** definem os modelos Sequelize e suas estruturas persistidas.

Na aplicação Express, as rotas e os middlewares comuns são compostos em
`src/app.js`; a inicialização do servidor fica em `src/server.js`.

### Regras de negócio nos services

As validações de categorias, paginação, seleção de campos e filtros ficam no
service de categorias. Isso mantém o controller focado na comunicação HTTP e
permite testar as regras do service sem fazer requisições HTTP.

### Estratégia de testes

O projeto usa Jest para testes de services, models, armazenamento de imagens e
rotas. Os testes HTTP usam Supertest contra a aplicação Express. O teste de
integração HTTP de busca de categorias atravessa rota, controller e service
reais; ele simula o registro dos modelos na fronteira de persistência para não
depender de MySQL.

## Justificativa

Essa organização separa o transporte HTTP da lógica da aplicação e do acesso
relacional. O uso de services com regras testáveis e a composição explícita da
aplicação facilitam testes focados e reduzem a necessidade de banco externo nos
testes automatizados.

## Consequências

- As regras ficam centralizadas nos services, que podem ser exercitados sem
  iniciar um servidor HTTP.
- Os testes HTTP verificam o comportamento observável da aplicação Express.
- Os testes de integração que simulam a fronteira de persistência não validam a
  conexão real, as consultas SQL ou o comportamento do MySQL; esses aspectos
  exigem validação com banco disponível.
- A divisão em módulos requer que controllers e services sejam mantidos
  consistentes com os contratos entre si.

Este registro descreve a arquitetura presente no código; não introduz padrões
ou camadas que não estejam implementados.
