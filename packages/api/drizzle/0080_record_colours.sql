CREATE TABLE "record_colours" (
	"record_type" text NOT NULL,
	"record_id" text NOT NULL,
	"colour" text NOT NULL,
	CONSTRAINT "record_colours_record_type_record_id_pk" PRIMARY KEY("record_type","record_id")
);
