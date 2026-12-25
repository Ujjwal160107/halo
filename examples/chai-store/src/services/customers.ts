import { pool } from "../lib/db";

export async function findCustomer(email: string) {
  const result = await pool.query(
    `SELECT * FROM customers WHERE email = '${email}'`,
  );
  return result.rows[0];
}
