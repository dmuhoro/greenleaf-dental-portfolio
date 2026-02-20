CREATE POLICY "Allow public form submissions" 
ON leads FOR INSERT TO anon WITH CHECK (true);