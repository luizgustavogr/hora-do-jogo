# Hora do Jogo

Reserva de quadras de futebol, futevôlei e tênis com pagamento por Pix. A pessoa escolhe a quadra, o dia, a duração (1h, 1h30 ou 2h) e o horário. O horário fica guardado por 15 minutos à espera do pagamento e, se o Pix não cair, volta para a agenda.

Projeto feito para o desafio técnico de Desenvolvedor Fullstack Pleno. O objetivo é mostrar um checkout completo em que duas pessoas nunca ficam com o mesmo horário e nenhuma reserva é confirmada sem o backend confirmar o pagamento.

## Telas

![Tela inicial com a lista de quadras](docs/images/home.png)

| Escolha do horário | Pagamento por Pix |
| --- | --- |
| ![Página da quadra com dia, duração, horário e dados de quem reserva](docs/images/court.png) | ![Reserva aguardando o Pix, com QR Code e código para copiar](docs/images/pix.png) |

![Minhas reservas, com a situação de cada uma](docs/images/bookings.png)

<p>
  <img src="docs/images/mobile-home.png" alt="Tela inicial no celular" width="260">
  <img src="docs/images/mobile-confirmed.png" alt="Reserva confirmada no celular" width="260">
</p>

## Como rodar

Você precisa do Docker e de um token de staging da Juntos Se Faz, obtido em <https://www.juntosefaz.com.br/gateway/conta>.

```bash
cp .env.example .env     # preencha GATEWAY_TOKEN
docker compose up --build
```

- Site: <http://localhost:8080>
- Documentação da API (Swagger): <http://localhost:8080/api/docs>

As tabelas e as quadras são criados quando a API sobe.

### Sem Docker para a aplicação

Requer Node.js 22 ou mais novo.

```bash
npm install
docker compose up -d db  # ou aponte DATABASE_URL para um PostgreSQL seu
npm run dev:api          # http://localhost:3333
npm run dev:web          # http://localhost:5173, em outro terminal
```

`npm run migrate` aplica as migrações sem subir a API.

### Testes

```bash
docker compose up -d db
npm test
```

Os testes da API usam um PostgreSQL real, no banco `quadras_test`, que é apagado e recriado a cada execução. Para usar outro servidor, defina `TEST_DATABASE_URL`. A gateway é trocada por uma versão falsa somente nos testes, então eles não precisam de token.

### Publicar na Vercel

O site, a API e o banco ficam em um projeto só. A pasta raiz do projeto na Vercel é `web`, e o resto vem de [web/vercel.json](web/vercel.json).

1. Importe o repositório com a pasta raiz `web` e cadastre `GATEWAY_BASE_URL`, `GATEWAY_TOKEN` e `PAYMENT_SIMULATION_ENABLED`.
2. Em **Storage**, crie um PostgreSQL (Neon) e conecte ao projeto. Isso preenche `DATABASE_URL`.
3. Publique de novo. As tabelas e as quadras são criadas na primeira visita.

## Variáveis de ambiente

| Variável | Para que serve |
| --- | --- |
| `DATABASE_URL` | Conexão com o PostgreSQL. O Compose substitui pelo banco dele |
| `PORT` | Porta da API |
| `LOG_LEVEL` | Nível dos logs em JSON |
| `COOKIE_SECURE` | `true` quando houver HTTPS |
| `TRUST_PROXY` | Quantos proxies existem na frente da API, para o limite de requisições enxergar o IP certo |
| `GATEWAY_BASE_URL` | Endereço da gateway |
| `GATEWAY_TOKEN` | Token de staging. **Segredo**, lido só pelo backend |
| `GATEWAY_TIMEOUT_MS` | Tempo máximo de espera pela gateway |
| `HOLD_MINUTES` | Por quanto tempo o horário fica guardado sem pagamento |
| `PAYMENT_SIMULATION_ENABLED` | Libera os botões que simulam o resultado do Pix |

## Tecnologias

- **API:** Node.js, Express 5, TypeScript, PostgreSQL com SQL direto (`pg`), Zod, Pino.
- **Web:** React, Vite, TypeScript e CSS puro.
- **Testes:** Vitest, Supertest e Testing Library.
- **Infra:** Docker Compose, nginx e GitHub Actions.

```
api/
  migrations/        esquema e quadras
  src/courts/        quadras e horários livres
  src/bookings/      rotas e consultas de reservas
  src/payments/      estados, regras de pagamento e integração com a gateway
web/
  src/pages/         telas
  src/components/    agenda, checkout, painel do Pix e avisos
```

`payments/service.ts` tem as regras e só conhece a interface de `payments/gateway.ts`. O que é específico da Juntos Se Faz está em `payments/juntos-se-faz.ts`. Trocar de gateway é escrever outro arquivo como esse.

## Fluxo de pagamento

Gateway: **Juntos Se Faz, em staging**.

1. A web cria a reserva (`POST /api/bookings`), que já bloqueia o horário. O preço vem do banco, nunca do navegador.
2. A web pede o Pix (`POST /api/bookings/:id/payments`). A API registra a tentativa, chama a gateway e confere se valor e referência voltaram iguais.
3. A tela da reserva consulta a API a cada 4 segundos. A API consulta a gateway no máximo a cada 10 segundos por pagamento, porque o limite dela é de 120 requisições por minuto.
4. Com o pagamento aprovado, a reserva vira `paid` na mesma transação.

```
pagamento:  creating ─> pending ─> approved | declined | cancelled | expired
                └─> failed
reserva:    pending ─> paid | cancelled | expired
```

Depois de uma recusa ou falha, o horário continua guardado e aceita outro Pix até o fim dos 15 minutos.

Uma tarefa roda a cada 30 segundos e encerra as reservas vencidas. Antes de liberar o horário, ela consulta a gateway e pede que o Pix seja vencido lá. Se a gateway não responder, o horário continua bloqueado até a próxima tentativa. É melhor segurar uma vaga por mais um minuto do que vender duas vezes.

### O que é simulado

Não há mock no código da aplicação: todas as chamadas vão para a API de staging. Mas a própria gateway é simulada. Segundo a documentação dela, nada é gravado, o código Pix não pode ser pago e a consulta sempre devolve `pending`.

Por isso a tela da reserva tem um quadro "Ambiente de testes". Os botões passam pelo backend, que chama `/approve`, `/decline` ou `/expire` na gateway e aplica a resposta. Com `PAYMENT_SIMULATION_ENABLED=false`, essa rota deixa de existir.

### Por que não há webhook

A documentação da gateway não descreve o formato das notificações nem uma assinatura. Um endpoint público que confirma reservas sem conseguir verificar quem chamou seria uma falha de segurança. A confirmação é feita por consulta. Se a gateway passar a documentar a assinatura, o webhook entra como mais uma origem para `settle()`, que já trata eventos repetidos e fora de ordem.

## Decisões

- **Uma única função muda o estado do pagamento.** `settle()` trava a reserva, valida a transição e grava o evento em `payment_events`. Uma aprovação que chega depois do cancelamento fica registrada, mas não é aplicada.
- **Quem evita a reserva dupla é o banco.** Uma restrição de exclusão compara os intervalos de cada quadra e recusa qualquer sobreposição entre reservas pendentes ou pagas, mesmo com cliques simultâneos. Dois índices únicos impedem dois Pix abertos ou duas aprovações na mesma reserva.
- **Idempotência.** `Idempotency-Key` evita reservas duplicadas quando a resposta se perde. Pedir o Pix duas vezes devolve o mesmo.
- **Sem login.** O comprador é identificado por um segredo aleatório em cookie `httpOnly`, e o banco guarda só o hash. Saber o ID de uma reserva não dá acesso a ela. O custo é que o histórico fica preso ao navegador.
- **Poucos dados pessoais.** Só nome e e-mail, e nenhum dos dois é enviado à gateway.
- **Horário de São Paulo.** O banco guarda o instante em UTC. A conversão usa o fuso das quadras, não o do visitante.
- **Início a cada meia hora.** Com reservas de 1h30, inícios só em hora cheia deixariam meia hora perdida.
- **Valores em centavos**, como inteiros. A conversão para reais acontece só na chamada à gateway.
- **Token protegido.** Fica no `.env`, não aparece em logs nem erros, e um hook de pre-commit bloqueia commits que o contenham.

### CI e segurança

A cada push na `main` e em cada pull request, o GitHub Actions roda:

- **CI:** lint, tipos, testes e build. Depois sobe tudo no Docker, sem token, e executa `npm run security`, que ataca o sistema de fora: horário disputado por várias pessoas, reserva de outra pessoa, preço adulterado, arquivos do servidor e excesso de requisições.
- **CodeQL:** procura falhas de segurança no código.
- **Security:** procura vulnerabilidades conhecidas nas dependências. Roda também toda segunda-feira.

O Dependabot propõe atualizações uma vez por mês. No Compose, os contêineres rodam só com os privilégios de que precisam, e a API roda sem root e com disco somente leitura.

### Limitações conhecidas

- Uma pessoa pode guardar vários horários sem pagar. O limite de requisições reduz o abuso, mas um sistema real pediria login ou um teto por pessoa.
- As quadras são cadastradas por migração, sem painel administrativo.
- A tarefa que libera horários vencidos roda dentro da API. Com várias instâncias, eu a moveria para um processo próprio. Na Vercel não há processo sempre ligado, então são as visitas que disparam a tarefa.
- Na Vercel, o limite de requisições é contado por instância da API, então é menos rígido do que no Docker.
- Reserva paga não pode ser cancelada, porque não há estorno.

### Ideia que ficou de fora

**Confirmação por WhatsApp.** Pensei em avisar a pessoa quando o pagamento fosse aprovado, mas a API oficial depende de aprovação da Meta, e quem avaliasse o projeto não conseguiria testar. Em um produto real, seria um dos próximos passos.

## API

A referência completa está em `/api/docs` e em [api/openapi.yaml](api/openapi.yaml).

| Método e rota | Função |
| --- | --- |
| `GET /api/courts` | Quadras, com `kind` |
| `GET /api/courts/:slug` | Uma quadra |
| `GET /api/courts/:slug/slots` | Horários de um dia, com `date` e `duration` |
| `POST /api/bookings` | Reserva um horário |
| `GET /api/bookings` | Histórico, com `status`, `page` e `pageSize` |
| `GET /api/bookings/:id` | Reserva e pagamento atual |
| `POST /api/bookings/:id/payments` | Gera o Pix |
| `POST /api/bookings/:id/cancel` | Cancela a reserva |
| `POST /api/bookings/:id/simulation` | Simula o resultado (staging) |

```bash
# use uma data dentro dos próximos 14 dias
curl -c cookies.txt -X POST http://localhost:8080/api/bookings \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: 0b8f3c1e-7a52-4c0e-9f5e-3f1f5a1f2b11' \
  -d '{"courtSlug":"society-coberta","date":"2027-01-02","time":"19:00","duration":90,"customer":{"name":"Ana Souza","email":"ana@example.com"}}'
```

```json
{
  "booking": {
    "id": "5f0c6a52-6f0e-4a57-9a55-0d6a3a3f7c1e",
    "courtName": "Society coberta",
    "courtAddress": "Rua do Apito, 120, Jardim da Várzea, São Paulo",
    "startsAt": "2027-01-02T22:00:00.000Z",
    "endsAt": "2027-01-02T23:30:00.000Z",
    "amountCents": 33000,
    "customerName": "Ana Souza",
    "customerEmail": "ana@example.com",
    "status": "pending",
    "holdUntil": "2026-12-29T21:15:00.000Z",
    "createdAt": "2026-12-29T21:00:00.000Z"
  }
}
```

Erros seguem sempre o mesmo formato:

```json
{ "error": { "code": "slot_taken", "message": "Alguém acabou de reservar esse horário. Escolha outro." } }
```

## Uso de inteligência artificial

- **Ferramenta:** Claude Code (Anthropic).
- **Onde foi usada:** leitura da documentação das gateways, proposta de arquitetura e escrita do código, dos testes e deste README.
- **O que foi decidido por mim:** o tema, a stack, a gateway e o uso de Docker.
- **Validação:** testes automatizados da API com PostgreSQL real e da interface, checagem de tipos, e o fluxo completo executado no navegador contra o staging da gateway.
