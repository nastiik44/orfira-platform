-- НЕОБЯЗАТЕЛЬНО. Нужен, только если хотите отдельного пользователя БД вместо postgres.
-- Выполнять в pgAdmin: подключиться под postgres -> база postgres -> Query Tool.
-- Замените пароль перед запуском.
CREATE ROLE orfira_app LOGIN PASSWORD 'CHANGE_ME_TO_STRONG_PASSWORD';

-- CREATE DATABASE нельзя выполнять внутри транзакции. Если pgAdmin ругается,
-- создайте базу мышкой: Databases -> Create -> Database..., имя orfira, Owner orfira_app.
CREATE DATABASE orfira OWNER orfira_app;
