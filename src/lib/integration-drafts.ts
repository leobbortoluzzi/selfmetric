// Checkbox order and display labels don't affect the saved bindings.
export function pixelDraftSnapshot<
  T extends {
    events: string[]
    adsets: { account_id: string; adset_id: string }[]
  },
>(draft: T) {
  return JSON.stringify({
    ...draft,
    events: draft.events.toSorted(),
    adsets: draft.adsets
      .map(({ account_id, adset_id }) => [account_id, adset_id])
      .sort(),
  })
}

export function metaDraftSnapshot<T extends { accountIds: string[] }>(
  draft: T
) {
  return JSON.stringify({
    ...draft,
    accountIds: draft.accountIds.toSorted(),
  })
}
