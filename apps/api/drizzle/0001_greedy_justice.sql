CREATE TABLE "transfers" (
	"hash" text PRIMARY KEY NOT NULL,
	"sender" text NOT NULL,
	"nonce" text NOT NULL,
	"operation" jsonb NOT NULL,
	"status" text NOT NULL,
	"transaction_hash" text,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hash_format" CHECK ("transfers"."hash" ~ '^0x[0-9a-f]{64}$'),
	CONSTRAINT "status_values" CHECK ("transfers"."status" in ('pending', 'succeeded', 'failed')),
	CONSTRAINT "transaction_hash_format" CHECK ("transfers"."transaction_hash" is null or "transfers"."transaction_hash" ~ '^0x[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_sender_wallets_address_fk" FOREIGN KEY ("sender") REFERENCES "public"."wallets"("address") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "transfers_one_open_per_sender" ON "transfers" USING btree ("sender") WHERE "transfers"."status" = 'pending';