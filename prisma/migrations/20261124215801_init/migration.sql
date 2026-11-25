-- Расширение первым стейтментом: без него CREATE TABLE с vector(...) падает
-- и в основной БД, и в shadow-базе при migrate dev.
CREATE EXTENSION IF NOT EXISTS vector SCHEMA public;

CREATE SCHEMA IF NOT EXISTS "identity";
CREATE SCHEMA IF NOT EXISTS "users";
CREATE SCHEMA IF NOT EXISTS "shops";
CREATE SCHEMA IF NOT EXISTS "catalog";
CREATE SCHEMA IF NOT EXISTS "cart";
CREATE SCHEMA IF NOT EXISTS "orders";
CREATE SCHEMA IF NOT EXISTS "payments";
CREATE SCHEMA IF NOT EXISTS "search";
CREATE SCHEMA IF NOT EXISTS "platform";

CREATE SEQUENCE IF NOT EXISTS "orders"."order_number_seq" START WITH 1 INCREMENT BY 1;
