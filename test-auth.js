import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

async function runTests() {
  console.log("Testing auth scenarios...");

  console.log("\\n--- 1. Testing Registration ---");
  const randomEmail = `test_${Date.now()}@example.com`;
  const { data: d1, error: e1 } = await supabase.auth.signUp({
    email: randomEmail,
    password: 'Password123'
  });
  console.log(e1 ? `Error: ${e1.message}` : `Success! User ID: ${d1.user?.id}`);

}

runTests().catch(console.error);
