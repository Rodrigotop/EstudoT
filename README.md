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

## Contas e sincronização MySQL

O app oferece cadastro, login e saída da conta. Senhas são armazenadas com hash scrypt. A sessão usa cookie `HttpOnly` e o servidor grava apenas o hash do token da sessão. `user_study_state` guarda, por usuário, o snapshot completo com `subjects`, `topics`, `sessions`, `blocks`, `timer`, `chat`, grade e campos futuros; `revision` evita que uma sessão sobrescreva outra sem aviso. O primeiro cadastro em um navegador com dados locais envia esse estado à conta nova. Ao entrar numa conta que já tem dados remotos, o estado remoto é carregado.

1. No Railway, adicione um serviço MySQL ao mesmo projeto do app.
2. No serviço web do Atlas, crie `MYSQL_URL` como referência à variável `MYSQL_URL` do serviço MySQL (por exemplo `${{MySQL.MYSQL_URL}}`, usando o nome real do seu serviço).
3. O servidor executa [`schema.sql`](schema.sql) ao iniciar e cria as tabelas que faltarem.
4. Faça deploy do serviço web e use **Registrar** para criar uma conta.

Também é possível configurar as variáveis individuais `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD` e `MYSQLDATABASE`; `MYSQL_URL` é preferível dentro do Railway. As tabelas `app_users` e `auth_sessions` preparam contas e sessões revogáveis. O schema também cria um workspace legado sem login habilitado; não há senha padrão.

Antes de ligar um app que já contém dados locais a uma conta com um snapshot remoto, exporte uma cópia em **Configurações**. Se duas sessões tentarem gravar a mesma conta, a API detecta conflito pela revisão e pede recarregar.

## Materiais em PDF

Em **Matérias e assuntos**, abra um assunto e use **Anexar PDF** abaixo do editor. Os arquivos ficam na tabela `topic_files` do MySQL, visíveis apenas para a conta que os enviou, com limite de 10 MB por arquivo e 200 MB por conta. Eles não entram na exportação JSON.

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
