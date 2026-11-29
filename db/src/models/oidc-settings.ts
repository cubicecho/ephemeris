import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * Where a pairing was kept before the providers moved to `sso_providers`: one row or none. Only the boot move
 * (server/src/sso/migrate.ts) reads it, moves the pairing over and empties it. Kept for one release so an instance
 * that skips this one still moves; a later migration drops it. Credentials, so not in the GraphQL schema.
 */
export const oidcSettings = pgTable(
  'oidc_settings',
  {
    id: text('id').primaryKey().default('oidc'),
    issuer: text('issuer').notNull(),
    clientId: text('client_id').notNull(),
    clientSecret: text('client_secret'),
    // How the secret is sent to the token endpoint.
    clientAuth: text('client_auth').notNull().default('client_secret_basic'),
    // What the login page's button calls the provider.
    name: text('name').notNull(),
    // RFC 7592: what deletes the registration at the provider when this instance disconnects.
    registrationAccessToken: text('registration_access_token'),
    registrationClientUri: text('registration_client_uri'),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // One provider per instance, as a fact of the database rather than a habit of the code.
  (t) => [check('ck_oidc_settings_singleton', sql`${t.id} = 'oidc'`)],
);

/** The pairing row as read. */
export type OidcSettings = typeof oidcSettings.$inferSelect;
