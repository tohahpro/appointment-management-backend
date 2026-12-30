
# set -o errexit

# npm install
# npm run build
# npx prisma generate
# npx prisma migrate deploy


#!/usr/bin/env bash

set -o errexit

# Install dependencies including TypeScript types
npm ci --include=dev

# Generate Prisma Client
npm run db:generate

# Compile TypeScript
npm run build

# Apply pending database migrations
npx prisma migrate deploy --schema=./prisma/schema