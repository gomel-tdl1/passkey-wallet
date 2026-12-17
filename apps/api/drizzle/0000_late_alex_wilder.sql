CREATE TABLE "wallets" (
	"passkey_id" text PRIMARY KEY NOT NULL,
	"public_key_x" text NOT NULL,
	"public_key_y" text NOT NULL,
	"address" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallets_address_unique" UNIQUE("address"),
	CONSTRAINT "public_key_x_format" CHECK ("wallets"."public_key_x" ~ '^0x[0-9a-f]{64}$'),
	CONSTRAINT "public_key_y_format" CHECK ("wallets"."public_key_y" ~ '^0x[0-9a-f]{64}$'),
	CONSTRAINT "address_format" CHECK ("wallets"."address" ~ '^0x[0-9a-f]{40}$')
);
