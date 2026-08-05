const fs = require("fs");
const path = require("path");

const dir = "src/lib/supabase";
const files = fs.readdirSync(dir).filter(f => f.endsWith(".ts") && f !== "client.ts" && f !== "auth.ts");

for (const file of files) {
  const filePath = path.join(dir, file);
  let content = fs.readFileSync(filePath, "utf8");
  
  // 1. Remove <Type> from .from<Type>
  content = content.replace(/\.from<[^>]+>/g, ".from");
  
  // 2. Append .select() to .insert(data) if not already there
  // We match .insert(...) and check if .select() follows. If not, insert it.
  content = content.replace(/\.insert\(([^)]+)\)(?!\.select)/g, ".insert($1).select()");
  
  // 3. Append .select() to .update(...) if not already there
  content = content.replace(/\.update\(([^)]+)\)(?!\.select)/g, ".update($1).select()");
  
  // 4. Sometimes data is returned, but now it's typed as any. 
  // Let's add a generic cast if we can, or just let it be since it's any.
  // Actually, untyped Supabase returns any[] or any, which is assignable to everything.
  // Wait, in Supabase v2, if client is untyped, .from("table") returns PostgrestQueryBuilder<any, any>.
  // select("*") returns PostgrestFilterBuilder<any, any, any[], unknown>.
  // The data property is any[].
  // So assigning to Item[] works without cast.
  
  fs.writeFileSync(filePath, content);
}
