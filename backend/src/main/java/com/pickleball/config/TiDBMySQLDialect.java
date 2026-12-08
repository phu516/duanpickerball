package com.pickleball.config;

import org.hibernate.dialect.MySQLDialect;
import org.hibernate.engine.jdbc.dialect.spi.DialectResolutionInfo;

/** MySQL-compatible locking without the alias-qualified syntax rejected by TiDB. */
public class TiDBMySQLDialect extends MySQLDialect {
    public TiDBMySQLDialect() { super(); }
    public TiDBMySQLDialect(DialectResolutionInfo info) { super(info); }

    @Override
    protected boolean supportsAliasLocks() { return false; }
}
