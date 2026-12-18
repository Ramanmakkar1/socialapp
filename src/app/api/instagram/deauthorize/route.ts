// Meta "Deauthorize callback URL": called when a user removes the app from Instagram or Facebook.
import { META_APP, deauthorizeCallback } from "@/lib/metaDeletionCallbacks";

export async function POST(request: Request) {
  return deauthorizeCallback(request, META_APP);
}
