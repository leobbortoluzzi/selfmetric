export type QueueMessage =
  | {
      type: "meta_sync"
      syncId: string
      accountId: string
      connectionId?: string
      from: string
      to: string
      version?: number
    }
  | { type: "webhook_ingest"; deliveryId: string }
  | { type: "fx_rate"; currency: string; date: string }
