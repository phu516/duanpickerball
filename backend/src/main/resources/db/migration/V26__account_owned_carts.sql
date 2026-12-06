ALTER TABLE carts ADD COLUMN user_id BIGINT NULL;
ALTER TABLE carts ADD CONSTRAINT uq_carts_user UNIQUE (user_id);
ALTER TABLE carts ADD CONSTRAINT fk_carts_user FOREIGN KEY (user_id) REFERENCES users(id);
