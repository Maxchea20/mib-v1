import test from "node:test";
import assert from "node:assert/strict";
import {
  planLink, planChange, planRemove, undoOf, mergeLinks, countByRole, coverOf, toOption, filterOptions,
} from "./contactLinks.ts";

const S = (o = {}) => ({ contactId: 5, ownerId: null, ownerName: null, isBuyer: false, ...o });
const kinds = (p) => p.steps.map((s) => s.kind);

/* ------------------------------------------------------------------- link */

test("link as Buyer: adds a buyer row; many buyers per listing are fine", () => {
  const p = planLink("buyer", S({ ownerId: 9, ownerName: "Mr Lee" }));
  assert.equal(p.ok, true);
  assert.deepEqual(kinds(p), ["addBuyer"]);
});

test("link as Owner: sets the listing's owner when it has none", () => {
  const p = planLink("owner", S());
  assert.deepEqual(kinds(p), ["setOwner"]);
});

test("link as Owner is refused when someone else owns it, and the message names them", () => {
  const p = planLink("owner", S({ ownerId: 9, ownerName: "Mr Lee" }));
  assert.equal(p.ok, false);
  assert.equal(p.status, 409);
  assert.match(p.error, /Mr Lee is already the Owner/);
  assert.match(planLink("owner", S({ ownerId: 9 })).error, /Another contact is already the Owner/);
});

test("a contact is never linked twice to the same listing", () => {
  assert.equal(planLink("buyer", S({ isBuyer: true })).ok, false);
  assert.equal(planLink("owner", S({ isBuyer: true })).ok, false);
  assert.equal(planLink("buyer", S({ ownerId: 5 })).ok, false);
  assert.match(planLink("buyer", S({ ownerId: 5 })).error, /already linked .* Owner/);
});

/* ----------------------------------------------------------------- change */

test("Buyer -> Owner: new link first, old link second", () => {
  const p = planChange("owner", S({ isBuyer: true }));
  assert.deepEqual(kinds(p), ["setOwner", "removeBuyer"]);
});

test("Buyer -> Owner is refused when another contact owns the listing", () => {
  const p = planChange("owner", S({ isBuyer: true, ownerId: 9, ownerName: "Mr Lee" }));
  assert.equal(p.ok, false);
  assert.match(p.error, /Mr Lee/);
});

test("Owner -> Buyer: new link first, old link second", () => {
  const p = planChange("buyer", S({ ownerId: 5 }));
  assert.deepEqual(kinds(p), ["addBuyer", "clearOwner"]);
});

test("changing to the role it already has, or a link that does not exist, is refused", () => {
  assert.equal(planChange("buyer", S({ isBuyer: true })).ok, false);
  assert.equal(planChange("owner", S({ ownerId: 5 })).ok, false);
  const none = planChange("owner", S());
  assert.equal(none.ok, false);
  assert.equal(none.status, 404);
  assert.equal(planChange("buyer", S()).status, 404);
});

/* ----------------------------------------------------------------- remove */

test("remove takes away only the link", () => {
  assert.deepEqual(kinds(planRemove(S({ isBuyer: true }))), ["removeBuyer"]);
  assert.deepEqual(kinds(planRemove(S({ ownerId: 5 }))), ["clearOwner"]);
  // never clears somebody else's ownership
  const other = planRemove(S({ ownerId: 9 }));
  assert.equal(other.ok, false);
  assert.equal(other.status, 404);
});

test("every step has an undo that is its opposite", () => {
  for (const [a, b] of [["addBuyer", "removeBuyer"], ["setOwner", "clearOwner"]]) {
    assert.equal(undoOf({ kind: a }).kind, b);
    assert.equal(undoOf({ kind: b }).kind, a);
  }
});

/* ------------------------------------------------------------------- page */

test("merged list: buyer links newest first, then owned listings; nothing twice", () => {
  const out = mergeLinks(
    [{ id: 30 }, { id: 12 }],
    [
      { property_id: 7, created_at: "2026-12-01T00:00:00Z" },
      { property_id: 8, created_at: "2026-12-05T00:00:00Z" },
      { property_id: 12, created_at: "2026-12-06T00:00:00Z" }, // also owned: the owner link wins, no duplicate
    ]
  );
  assert.deepEqual(out.map((l) => [l.propertyId, l.role]), [[8, "buyer"], [7, "buyer"], [30, "owner"], [12, "owner"]]);
  assert.deepEqual(countByRole(out), { total: 4, buyer: 2, owner: 2 });
  assert.deepEqual(mergeLinks(null, undefined), []);
});

/* --------------------------------------------------------------- dropdown */

const small = (u) => u.replace("/img/", "/img/thumb/");

test("cover photo: the category's cover type, else the first photo, else none", () => {
  const photos = [{ photo_type: "Kitchen", image_url: "https://x/img/k.jpg" }, { photo_type: "Front House", image_url: "https://x/img/f.jpg" }];
  assert.equal(coverOf({ category: "Residential", property_photos: photos }, small), "https://x/img/thumb/f.jpg");
  assert.equal(coverOf({ category: "Commercial", property_photos: photos }, small), "https://x/img/thumb/k.jpg");
  assert.equal(coverOf({ category: "Residential", property_photos: [] }, small), null);
  assert.equal(coverOf({ category: "Residential", property_photos: [{ photo_type: "Front House", image_url: "https://x/a.jpg" }] }, () => null), "https://x/a.jpg");
});

test("dropdown option: tidy title, place, price, owner name", () => {
  const names = new Map([[9, "Mr Lee"]]);
  const o = toOption({ id: "12", title: "  Semi-D  ", area: "Lahat", city: "Ipoh", price: "760000", status: "Available", category: "Industrial", owner_id: 9, property_photos: [] }, names, small);
  assert.deepEqual(o, { id: 12, title: "Semi-D", area: "Lahat, Ipoh", price: 760000, status: "Available", thumb: null, ownerId: 9, ownerName: "Mr Lee" });
  const bare = toOption({ id: 3, title: null, area: "Menglembu", price: null }, names, small);
  assert.equal(bare.title, "Menglembu");
  assert.equal(bare.price, null);
  assert.equal(bare.ownerId, null);
  assert.equal(toOption({ id: 4 }, names, small).title, "Listing #4");
});

test("search finds by title or area, words in any order, and by listing number", () => {
  const opts = [
    toOption({ id: 157, title: "Pengkalan Industrial Park | Semi-D Factory", area: "Lahat", status: "Available" }, new Map(), small),
    toOption({ id: 163, title: "Ipoh Garden | Terrace House", area: "Taman Bandaraya", status: "Sold" }, new Map(), small),
  ];
  assert.deepEqual(filterOptions(opts, "").map((o) => o.id), [157, 163]);
  assert.deepEqual(filterOptions(opts, "factory lahat").map((o) => o.id), [157]);
  assert.deepEqual(filterOptions(opts, "TERRACE").map((o) => o.id), [163]);
  assert.deepEqual(filterOptions(opts, "sold").map((o) => o.id), [163]);
  assert.deepEqual(filterOptions(opts, "#157").map((o) => o.id), [157]);
  assert.deepEqual(filterOptions(opts, "nothing here"), []);
});
