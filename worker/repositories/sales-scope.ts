export const boundAccountIds = "SELECT value FROM json_each(?)"

export function salesScope(
  from: string,
  to: string,
  accountIds: readonly string[],
  gateway: string | null,
  product: string
) {
  const clauses = ["attribution_date BETWEEN ? AND ?"]
  const values: string[] = [from, to]
  if (accountIds.length) {
    clauses.push(`account_id IN (${boundAccountIds})`)
    values.push(JSON.stringify(accountIds))
  }
  if (gateway) {
    clauses.push("(provider = ? OR lower(platform_name) = ?)")
    values.push(gateway, gateway.toLowerCase())
  }
  if (product) {
    clauses.push("product_name = ?")
    values.push(product)
  }
  return { clauses, values }
}
