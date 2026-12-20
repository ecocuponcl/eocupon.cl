import { after } from "next/server";
import { checked, db, sync } from "./service";
import { hash, open, signed, Failure, type Account } from "./providers";

export async function webhook(req: Request, path: string[]) {
  const raw = await req.text();
  if (raw.length > 2000000) throw new Failure("Evento demasiado grande", 413);
  const deny = () => new Response(null, { status: 403 });
  let accounts: Account[] = [];
  let kind = "instagram";
  if (path[0] === "jumpseller") {
    const code = req.headers.get("Jumpseller-Store-Code");
    const signature = req.headers.get("Jumpseller-Hmac-Sha256") || "";
    if (!code || !signature) return deny();
    const a = checked(
      await db()
        .from("connect_accounts")
        .select()
        .eq("provider", "jumpseller")
        .eq("external_id", code)
        .maybeSingle(),
    );
    if (!a) return deny();
    const c = open(a);
    kind = req.headers.get("Jumpseller-Event") || "";
    if (path[1] === "uninstall") {
      if (
        kind !== "app_uninstalled" ||
        !signed(raw, process.env.JUMPSELLER_CLIENT_SECRET || "", signature)
      )
        return deny();
      const data = JSON.parse(raw);
      if (
        !data.store_id ||
        String(data.store_id) !== path[2] ||
        (c.storeId && c.storeId !== path[2])
      )
        return deny();
      // Store code is an unsigned header. If the API didn't supply an immutable ID,
      // never delete a different store's connection on the basis of this header.
      if (c.storeId) {
        checked(await db().from("connect_accounts").delete().eq("id", a.id));
        return new Response(null, { status: 204 });
      }
    } else if (
      !c.hooks?.some((h) => h.event === kind && signed(raw, h.key, signature))
    )
      return deny();
    accounts = [a];
  } else {
    const sig = req.headers.get("x-hub-signature-256") || "";
    if (
      !sig.startsWith("sha256=") ||
      !signed(raw, process.env.META_APP_SECRET || "", sig.slice(7), "hex")
    )
      return deny();
    const data = JSON.parse(raw);
    if (data.object !== "instagram" || !Array.isArray(data.entry))
      return deny();
    accounts = checked(
      await db()
        .from("connect_accounts")
        .select()
        .eq("provider", "instagram")
        .neq("secret", "")
        .in(
          "external_id",
          data.entry.map((x: { id: string }) => String(x.id)),
        ),
    );
  }
  for (const a of accounts) {
    const digest = hash(a.id + ":" + kind + ":" + raw);
    const event = await db()
      .from("connect_events")
      .insert({ account_id: a.id, digest, kind });
    if (event.error?.code === "23505") continue;
    checked(event);
    after(async () => {
      await sync(a).catch(() => {});
    });
  }
  return new Response(null, { status: 200 });
}
