CREATE TABLE "exchange_rates" (
	"currency" char(3) NOT NULL,
	"date" date NOT NULL,
	"per_eur" numeric(20, 10) NOT NULL,
	CONSTRAINT "exchange_rates_currency_date_pk" PRIMARY KEY("currency","date"),
	CONSTRAINT "exchange_rates_per_eur_positive" CHECK ("exchange_rates"."per_eur" > 0),
	CONSTRAINT "exchange_rates_not_euro" CHECK ("exchange_rates"."currency" <> 'EUR')
);
