// Threads app "Delete callback URL": signed with THREADS_APP_SECRET; deletes the user's Threads data and
// returns a status link + code (see docs/APPROVALS.md).
import { THREADS_APP, dataDeletionCallback } from "@/lib/metaDeletionCallbacks";

export async function POST(request: Request) {
  return dataDeletionCallback(request, THREADS_APP);
}
