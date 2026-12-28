# Atlas · Central de Estudos

Aplicação responsiva de estudos em HTML, CSS e JavaScript puro. Inclui painel executivo, currículo, cronograma com recuperação automática, Pomodoro, conquistas e caderno com PrometheAI.

## Executar

Com Node.js 18 ou superior, abra um terminal nesta pasta e execute:

```sh
npm start
```

Acesse http://localhost:3000. Não há dependências para instalar. Também é possível abrir `index.html` diretamente para usar os recursos locais. O servidor é necessário para a integração com a API.

## Primeiros passos

O primeiro acesso carrega matérias e registros de exemplo. Em **Configurações**, use **Limpar dados de estudo** para começar com as três matérias iniciais vazias. Exporte uma cópia JSON antes de limpar dados importantes.

- Em **Matérias e assuntos**, gerencie matérias e edite status, domínio, acertos, total de questões e última revisão.
- Em **Cronograma**, adicione, mova e conclua blocos. Ao abrir a aplicação ou atualizar a tela, blocos vencidos são movidos para o primeiro dia sem bloco pendente. A data original é preservada e o bloco fica destacado como recuperação. Entre atrasados, domínio e acerto menores recebem prioridade.
- Em **Grade fixa até a prova**, configure início, data da prova, dias, períodos e duração dos blocos. A grade gera ocorrências semanais até a prova. É possível restaurar uma semana, desligar a grade e editar, ordenar ou reagendar blocos individuais. Blocos concluídos e alterações manuais são preservados ao editar ou desligar a grade.

### Cascata e ciclo de revisão

A grade da Semana 1 permanece como molde de matérias, dias e períodos. O recálculo distribui os assuntos nos slots automáticos da mesma matéria. Um assunto vencido entra no próximo slot disponível e desloca os seguintes. Quando não há slot até a prova, o atraso aparece na fila de pendências.

Após os atrasos, o ciclo usa os assuntos ainda não estudados e, em seguida, revisões dos assuntos concluídos há mais tempo. As revisões futuras são projeções e são recalculadas a cada conclusão. Use **Travar** para proteger um bloco automático. Blocos editados manualmente, travados, concluídos ou com timer ativo ficam preservados. As alterações são salvas no navegador.
- Em **Timer de foco**, escolha matéria, assunto e duração. Sessões de foco concluídas registram tempo e 2 XP por minuto. Pausas não geram XP. O timer recupera o término após fechar a aba. Reiniciar descarta a sessão em andamento mediante confirmação.
- Em **Conquistas**, acompanhe níveis, medalhas e ranking pessoal de semanas por tempo estudado. As medalhas refletem os dados atuais.
- Em **Caderno digital**, edite notas em Markdown simples, consulte a prévia e converse com o PrometheAI. Sem API, o assistente usa roteiros locais e as notas disponíveis.

## PrometheAI com Gemini

Configure `GEMINI_API_KEY` no ambiente do processo do servidor. Opcionalmente defina `GEMINI_MODEL` e `PORT`. O arquivo `.env.example` documenta os nomes das variáveis. O servidor não carrega arquivos .env automaticamente.

Exemplo no PowerShell, com a chave já disponível na variável de ambiente:

```powershell
npm start
```

Ative **Usar API do servidor** em Configurações. Ao enviar uma mensagem, o assunto, a matéria, as notas e a pergunta são enviados ao Google Gemini pelo servidor local. A chave permanece no servidor. Consulte a [referência da API](https://ai.google.dev/api/generate-content).

Localmente, sem a variável PORT, o servidor escuta em 127.0.0.1. Em ambientes com PORT, como Railway, ele escuta em 0.0.0.0. A API de IA em servidor público exige também AI_ACCESS_TOKEN. Informe esse token em Configurações para a sessão atual do navegador. Sem token configurado no servidor, a API pública fica desabilitada.

## Deploy no Railway

Conecte o serviço ao repositório e use `npm start` como comando de inicialização. Railway fornece `PORT` automaticamente. A rota `/health` responde com status 200 e pode ser usada como health check. Gere o domínio público nas configurações de rede do serviço.

Para usar o Gemini, configure `GEMINI_API_KEY` e um `AI_ACCESS_TOKEN` longo e aleatório nas variáveis do serviço. Guarde o token em segredo. Ative a API nas configurações da aplicação e informe o token. O acesso à IA pode gerar custos no provedor. Para uso público amplo, implemente autenticação individual, limites de requisição e monitoramento de custos.

## Sincronização MySQL

O app continua salvando localmente em `atlas-study-v1` e, quando **Sincronizar dados com MySQL** está ativa em Configurações, sincroniza o snapshot completo com o backend. `user_study_state` guarda `subjects`, `topics`, `sessions`, `blocks`, `timer`, `chat`, grade e campos futuros em `payload` JSON, relacionado por chave estrangeira a `app_users`. `revision` evita que uma sessão sobrescreva silenciosamente outra. `auth_sessions` e os campos de email/senha já deixam a estrutura pronta para implementar login depois; o login ainda não está ativo.

1. No Railway, adicione um serviço MySQL ao mesmo projeto do app.
2. Abra o serviço web do Atlas e crie a variável `MYSQL_URL` como referência à variável `MYSQL_URL` do serviço MySQL (por exemplo `${{MySQL.MYSQL_URL}}`, usando o nome real do seu serviço).
3. Crie `STUDY_ACCESS_TOKEN` como um segredo longo e aleatório no serviço web. Não o coloque no código nem em GitHub. Deixe `STUDY_USER_ID=1` para usar a conta inicial sem login.
4. Abra o console SQL do MySQL no Railway e execute [`schema.sql`](schema.sql).
5. Faça deploy do serviço web. No app, abra **Configurações**, marque **Sincronizar dados com MySQL**, informe o mesmo `STUDY_ACCESS_TOKEN` e salve.

Também é possível configurar as variáveis individuais `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD` e `MYSQLDATABASE`; `MYSQL_URL` é preferível dentro do Railway. O endpoint `/api/study` exige token quando o servidor está exposto publicamente. O token é guardado em `sessionStorage` e precisa ser informado novamente em uma nova sessão do navegador. Sem token ou sem MySQL, o app continua usando o armazenamento local. Antes do login, o servidor usa o usuário `id=1`; depois, a autenticação poderá escolher um `user_id` e manter os snapshots isolados por conta.

A sincronização inicial, com uma tabela vazia, envia os dados locais para o MySQL. Quando já há snapshot remoto, ele é carregado no navegador. Se uma gravação concorrente alterar a revisão, a API responde com conflito e pede recarregar a página antes de continuar.

## Verificação

```sh
npm run check
npm test
```

O teste de fumaça executa a lógica da aplicação em um ambiente DOM simulado e verifica navegação, persistência, timer e recuperação de blocos. A validação visual em navegadores e dispositivos reais permanece recomendada.

## Arquivos

| Arquivo | Papel |
| --- | --- |
| index.html | Estrutura e navegação |
| style.css | Tema escuro e layout responsivo |
| app.js | Interface, regras e persistência |
| server.js | Servidor local e integração opcional com Gemini |
| tests/smoke.js | Testes da lógica |
