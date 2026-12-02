// A paired phone's own notifications (docs/specs/2026-12-02-install-the-phone-view-as-an-android-app.md, The phone's
// row and routes). Every route acts on the phone the guard's cookie check recorded, and on no other: there's no id in
// the path or the body. Loopback, and a phone signed out since, get 404.
import type { Request, Router } from "express";
import { HttpError } from "../hive";
import type { PhoneNotifier } from "../notifications";
import { NOT_A_PHONE } from "../notifications/phones";
import { phoneOf } from "../security";
import { route } from "./route";

export function phoneRoutes(r: Router, phones: PhoneNotifier | undefined): void {
  /** The id of the phone this request comes from; anything else is a 404. */
  const caller = (req: Request): string => {
    const phone = phoneOf(req);
    if (!phone || !phones) throw new HttpError(404, NOT_A_PHONE);
    return phone.id;
  };

  r.get("/phone", route((req) => phones!.settings(caller(req))));
  r.patch("/phone", route((req) => phones!.patch(caller(req), req.body)));
  r.put("/phone/push", route((req) => phones!.subscribe(caller(req), req.body)));
  r.delete("/phone/push", route((req) => phones!.unsubscribe(caller(req))));
  r.post("/phone/test", route((req) => phones!.test(caller(req))));
}
