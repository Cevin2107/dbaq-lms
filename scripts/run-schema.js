#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !serviceKey) {
  console.error('❌ Thiếu NEXT_PUBLIC_SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey);

async function runSchema() {
  try {
    const schemaPath = path.join(__dirname, '../supabase/schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');

    console.log('🚀 Bắt đầu chạy schema.sql...');
    
    // PostgREST wraps a single RPC in a transaction. Never split PL/pgSQL bodies.
    const sql = schemaSql.replace(/^begin;\s*$/m, '').replace(/commit;\s*$/, '');
    const { error } = await supabase.rpc('exec_sql', { sql });
    if (error) throw new Error(error.message + ' Hãy kiểm tra dự án hoặc dùng SQL Editor trên dự án trống.');

    console.log('✅ Chạy schema xong!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Lỗi:', error.message);
    process.exit(1);
  }
}

runSchema();
