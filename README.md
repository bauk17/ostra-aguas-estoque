# Ostra Águas Estoque

**English** · [Português](README.pt-BR.md)

Inventory and order management for a water delivery business, built as an offline-first desktop app that stays in sync with a mobile app.

![Dashboard with monthly sales, active deliveries and recent orders](docs/images/dashboard.png)

> [!NOTE]
> This repository is public as a portfolio piece. The app is used privately by one business, so it is not offered for download, and every screenshot uses fictional data.

## What it does

- **Loads:** registers each stock entry with cost, sale price, breakages and expected profit.
- **Orders:** links each order to a load and updates its balance when the order is delivered, edited or removed.
- **Customers:** keeps contact details, delivery address and notes.
- **Products:** maintains the list offered when registering loads and orders.
- **Dashboard and reports:** shows monthly sales, active deliveries and stock movements.
- **Backups:** creates, imports, exports and restores copies of the local database.

| Orders | Loads |
| --- | --- |
| ![Orders list with status filters](docs/images/orders.png) | ![Loads list with remaining stock](docs/images/loads.png) |

## How it works

Each device reads and writes to its own SQLite database, so the app keeps working without internet. Changes are queued locally and sent to Supabase when a connection is available.

```mermaid
flowchart LR
  subgraph Desktop["Desktop · Tauri"]
    UI["React UI"] <--> Rust["Rust commands"]
    Rust <--> DesktopDb[("SQLite")]
    Rust --> DesktopQueue["Sync queue"]
  end

  subgraph Cloud["Supabase"]
    Postgres[("PostgreSQL")]
    Realtime["Realtime"]
    Postgres --> Realtime
  end

  subgraph Mobile["Mobile · Expo"]
    MobileApp["React Native UI"] <--> MobileDb[("SQLite")]
    MobileApp --> MobileQueue["Sync queue"]
  end

  DesktopQueue --> Postgres
  MobileQueue --> Postgres
  Realtime --> Rust
  Realtime --> MobileApp
```

The mobile app lives in a separate repository.

## Engineering highlights

- **Ordered sync queue.** A change and its queue entry are saved in the same transaction. Operations are sent in order, with increasing delays between retries, and an outage does not count as a failed attempt.
- **No silent data loss.** An update that changes no remote row is treated as a failure. The user can resend it, or discard it and restore the remote version.
- **Reconciliation on connect.** The app compares local and remote records when it connects, without overwriting changes still waiting to be sent.
- **One source of truth for stock.** A database trigger calculates the balance on the server, so two devices delivering at the same time cannot overwrite each other.
- **Account-based access.** Remote data requires sign-in, and the session is stored in the operating system's credential vault.

## Tech stack

| Area | Technologies |
| --- | --- |
| Interface | React 19, TypeScript, Vite, Tailwind CSS 4 |
| Desktop | Tauri 2, Rust, Tokio |
| Local data | SQLite with `rusqlite` |
| Cloud | Supabase Auth, PostgreSQL, Realtime |
| Mobile | React Native, Expo |

## Project structure

```text
UI/
├── src/                 React interface
│   ├── app/             Pages
│   ├── components/      Layout and shared UI
│   ├── features/        Data access and components by domain
│   └── hooks/           Session, theme, updates and sync failures
└── src-tauri/src/       Rust backend
    ├── commands/        Functions exposed to the interface
    ├── services/        Business rules
    ├── repositories/    SQLite queries
    ├── database/        Connection and migrations
    ├── backup/          Backup and restore
    └── sync/            Session, queue, initial pull and realtime
```
