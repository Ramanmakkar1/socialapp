// Threads app "Uninstall callback URL": signed with THREADS_APP_SECRET; disconnects the Threads account
// (tokens wiped; its data is purged after 30 days unless reconnected).
import { THREADS_APP, deauthorizeCallback } from "@/lib/metaDeletionCallbacks";

export async function POST(request: Request) {
  return deauthorizeCallback(request, THREADS_APP);
}
