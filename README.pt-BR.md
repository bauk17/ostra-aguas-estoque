# Ostra Águas Estoque

[English](README.md) · **Português**

Controle de estoque e pedidos para uma distribuidora de água: um app desktop que funciona sem internet e sincroniza com um app de celular.

![Dashboard com vendas do mês, entregas ativas e pedidos recentes](docs/images/dashboard.png)

> [!NOTE]
> Este repositório é público como portfólio. O app é de uso privado de uma empresa, então não é oferecido para download, e todas as capturas de tela usam dados fictícios.

## O que ele faz

- **Cargas:** registra cada entrada de estoque com custo, preço de venda, quebras e lucro esperado.
- **Pedidos:** liga cada pedido a uma carga e atualiza o saldo quando o pedido é entregue, editado ou excluído.
- **Clientes:** guarda contato, endereço de entrega e observações.
- **Produtos:** mantém a lista oferecida ao registrar cargas e pedidos.
- **Dashboard e relatório:** mostram vendas do mês, entregas ativas e movimentações de estoque.
- **Backups:** cria, importa, exporta e restaura cópias do banco local.

| Pedidos | Cargas |
| --- | --- |
| ![Lista de pedidos com filtros de status](docs/images/orders.png) | ![Lista de cargas com o saldo restante](docs/images/loads.png) |

## Como funciona

Cada aparelho lê e grava no próprio banco SQLite, então o app continua funcionando sem internet. As alterações entram em uma fila local e são enviadas ao Supabase quando há conexão.

```mermaid
flowchart LR
  subgraph Desktop["Desktop · Tauri"]
    UI["Interface React"] <--> Rust["Comandos Rust"]
    Rust <--> DesktopDb[("SQLite")]
    Rust --> DesktopQueue["Fila de envio"]
  end

  subgraph Cloud["Supabase"]
    Postgres[("PostgreSQL")]
    Realtime["Realtime"]
    Postgres --> Realtime
  end

  subgraph Mobile["Celular · Expo"]
    MobileApp["Interface React Native"] <--> MobileDb[("SQLite")]
    MobileApp --> MobileQueue["Fila de envio"]
  end

  DesktopQueue --> Postgres
  MobileQueue --> Postgres
  Realtime --> Rust
  Realtime --> MobileApp
```

O app de celular fica em outro repositório.

## Destaques técnicos

- **Fila de envio em ordem.** A alteração e o seu item na fila são gravados na mesma transação. As operações são enviadas em ordem, com esperas crescentes entre as tentativas, e ficar sem internet não conta como falha.
- **Nada se perde em silêncio.** Uma edição que não altera nenhum registro remoto é tratada como falha. O usuário pode reenviar, ou descartar e voltar à versão remota.
- **Conferência ao conectar.** O app compara os registros locais e remotos ao se conectar, sem sobrescrever o que ainda está na fila.
- **Uma única fonte para o saldo.** Um gatilho no banco calcula o saldo no servidor, então dois aparelhos entregando ao mesmo tempo não sobrescrevem um ao outro.
- **Acesso com conta.** Os dados remotos exigem login, e a sessão fica no cofre de senhas do sistema operacional.

## Tecnologias

| Área | Tecnologias |
| --- | --- |
| Interface | React 19, TypeScript, Vite, Tailwind CSS 4 |
| Desktop | Tauri 2, Rust, Tokio |
| Dados locais | SQLite com `rusqlite` |
| Nuvem | Supabase Auth, PostgreSQL, Realtime |
| Celular | React Native, Expo |

## Estrutura do projeto

```text
UI/
├── src/                 Interface em React
│   ├── app/             Páginas
│   ├── components/      Layout e componentes compartilhados
│   ├── features/        Acesso a dados e componentes por domínio
│   └── hooks/           Sessão, tema, atualizações e falhas de envio
└── src-tauri/src/       Backend em Rust
    ├── commands/        Funções expostas à interface
    ├── services/        Regras de negócio
    ├── repositories/    Consultas ao SQLite
    ├── database/        Conexão e migrações
    ├── backup/          Backup e restauração
    └── sync/            Sessão, fila, carga inicial e tempo real
```
