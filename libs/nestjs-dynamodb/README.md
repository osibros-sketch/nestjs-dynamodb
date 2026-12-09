# @osibros/nestjs-dynamodb

A NestJS persistence library for DynamoDB featuring generic repositories, lifecycle hooks, soft-delete support, and transaction orchestration.

## Features

- **Generic repositories**: a reusable repository layer so each entity does not need hand-written data-access code.
- **Lifecycle hooks**: run logic around persistence operations.
- **Soft delete**: mark records as deleted instead of removing them.
- **Transaction orchestration**: coordinate multi-item DynamoDB transactions.

<!-- TODO: add a one-line description under each feature once the exact API names are confirmed. -->

## Installation

```bash
npm install @osibros/nestjs-dynamodb
```

## Requirements

<!-- TODO: list the minimum supported versions, for example Node.js, @nestjs/common, @nestjs/core and the AWS SDK packages. Keep this in sync with peerDependencies in libs/nestjs-dynamodb/package.json. -->

This package is published as an ES module (`"type": "module"`) and ships its own TypeScript declarations.

## Quick start

<!-- TODO: replace with real code from the library's public API. Suggested walk-through:
     1. Register the module (forRoot / forRootAsync, or whatever the library exposes).
     2. Define an entity.
     3. Inject and use a repository.
-->

### Module setup

```ts
// TODO: module registration example
```

### Defining an entity

```ts
// TODO: entity example
```

### Using a repository

```ts
// TODO: repository usage example
```

## Guides

### Lifecycle hooks

<!-- TODO: which hooks exist, when they run, and how to register them. -->

### Soft delete

<!-- TODO: how to enable it, how deleted records are filtered, how to restore or hard-delete. -->

### Transactions

<!-- TODO: how to start a transaction, what operations can join it, and DynamoDB limits worth knowing (item count and size per transaction). -->

## Contributing

This library lives in a monorepo. Please open issues and pull requests against the repository it is published from.

## License

[MIT](./LICENSE)
