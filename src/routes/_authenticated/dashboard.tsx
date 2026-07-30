import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Car, LogOut, Plus, Pencil, Trash2, PackagePlus, Search, Heart, ShoppingCart, Minus } from "lucide-react";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger, SheetFooter,
} from "@/components/ui/sheet";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Driveline" },
      { name: "description", content: "Browse and manage the dealership vehicle inventory." },
    ],
  }),
  component: Dashboard,
});

type Vehicle = {
  id: string;
  make: string;
  model: string;
  category: string;
  price: number;
  quantity: number;
  image_url: string | null;
};

const FALLBACK_IMG =
  "https://images.unsplash.com/photo-1541899481282-d53bffe3c35d?w=800&auto=format&fit=crop";

const vehicleSchema = z.object({
  make: z.string().trim().min(1).max(100),
  model: z.string().trim().min(1).max(100),
  category: z.string().trim().min(1).max(50),
  price: z.number().min(0).max(10_000_000),
  quantity: z.number().int().min(0).max(1_000_000),
  image_url: z.string().trim().url().max(500).or(z.literal("")).optional(),
});

function Dashboard() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [showWishlistOnly, setShowWishlistOnly] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      setUserEmail(u.user?.email ?? null);
      setUserId(u.user?.id ?? null);
      if (u.user) {
        const { data } = await supabase.rpc("has_role", { _user_id: u.user.id, _role: "admin" });
        setIsAdmin(Boolean(data));
      }
    })();
  }, []);

  const { data: vehicles = [], isLoading } = useQuery({
    queryKey: ["vehicles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("vehicles").select("*").order("make");
      if (error) throw error;
      return data as Vehicle[];
    },
  });

  const { data: wishlist = [] } = useQuery({
    queryKey: ["wishlist", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from("wishlists").select("vehicle_id");
      if (error) throw error;
      return data.map((r) => r.vehicle_id) as string[];
    },
  });

  const { data: cart = [] } = useQuery({
    queryKey: ["cart", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cart_items")
        .select("id, vehicle_id, quantity");
      if (error) throw error;
      return data as { id: string; vehicle_id: string; quantity: number }[];
    },
  });

  const cartMap = useMemo(() => {
    const m = new Map<string, { id: string; quantity: number }>();
    cart.forEach((c) => m.set(c.vehicle_id, { id: c.id, quantity: c.quantity }));
    return m;
  }, [cart]);
  const cartCount = useMemo(() => cart.reduce((s, c) => s + c.quantity, 0), [cart]);

  const wishlistSet = useMemo(() => new Set(wishlist), [wishlist]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let out = vehicles;
    if (showWishlistOnly) out = out.filter((v) => wishlistSet.has(v.id));
    if (q) {
      out = out.filter(
        (v) =>
          v.make.toLowerCase().includes(q) ||
          v.model.toLowerCase().includes(q) ||
          v.category.toLowerCase().includes(q),
      );
    }
    return out;
  }, [vehicles, search, showWishlistOnly, wishlistSet]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["vehicles"] });
  const invalidateWishlist = () => qc.invalidateQueries({ queryKey: ["wishlist", userId] });
  const invalidateCart = () => qc.invalidateQueries({ queryKey: ["cart", userId] });

  const addToCart = async (vehicle: Vehicle) => {
    if (!userId) return;
    const existing = cartMap.get(vehicle.id);
    if (existing) {
      if (existing.quantity >= vehicle.quantity) {
        toast.error("No more stock available");
        return;
      }
      const { error } = await supabase
        .from("cart_items")
        .update({ quantity: existing.quantity + 1 })
        .eq("id", existing.id);
      if (error) toast.error(error.message);
      else { toast.success("Cart updated"); invalidateCart(); }
    } else {
      const { error } = await supabase
        .from("cart_items")
        .insert({ user_id: userId, vehicle_id: vehicle.id, quantity: 1 });
      if (error) toast.error(error.message);
      else { toast.success("Added to cart"); invalidateCart(); }
    }
  };

  const updateCartQty = async (itemId: string, quantity: number) => {
    if (quantity <= 0) {
      const { error } = await supabase.from("cart_items").delete().eq("id", itemId);
      if (error) toast.error(error.message);
      else invalidateCart();
      return;
    }
    const { error } = await supabase.from("cart_items").update({ quantity }).eq("id", itemId);
    if (error) toast.error(error.message);
    else invalidateCart();
  };

  const checkout = async () => {
    for (const item of cart) {
      for (let i = 0; i < item.quantity; i++) {
        const { error } = await supabase.rpc("purchase_vehicle", { _vehicle_id: item.vehicle_id });
        if (error) { toast.error(error.message); invalidate(); invalidateCart(); return; }
      }
      await supabase.from("cart_items").delete().eq("id", item.id);
    }
    toast.success("Checkout complete");
    invalidate();
    invalidateCart();
  };

  const toggleWishlist = async (vehicleId: string) => {
    if (!userId) return;
    if (wishlistSet.has(vehicleId)) {
      const { error } = await supabase
        .from("wishlists")
        .delete()
        .eq("user_id", userId)
        .eq("vehicle_id", vehicleId);
      if (error) toast.error(error.message);
      else {
        toast.success("Removed from wishlist");
        invalidateWishlist();
      }
    } else {
      const { error } = await supabase
        .from("wishlists")
        .insert({ user_id: userId, vehicle_id: vehicleId });
      if (error) toast.error(error.message);
      else {
        toast.success("Added to wishlist");
        invalidateWishlist();
      }
    }
  };

  const purchase = async (id: string) => {
    const { error } = await supabase.rpc("purchase_vehicle", { _vehicle_id: id });
    if (error) toast.error(error.message);
    else {
      toast.success("Purchase complete");
      invalidate();
    }
  };

  const restock = async (id: string, amount: number) => {
    const { error } = await supabase.rpc("restock_vehicle", {
      _vehicle_id: id,
      _amount: amount,
    });
    if (error) toast.error(error.message);
    else {
      toast.success(`Restocked +${amount}`);
      invalidate();
    }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this vehicle?")) return;
    const { error } = await supabase.from("vehicles").delete().eq("id", id);
    if (error) toast.error(error.message);
    else {
      toast.success("Deleted");
      invalidate();
    }
  };

  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2 font-semibold">
            <Car className="h-5 w-5" /> Driveline
            {isAdmin && <Badge variant="secondary" className="ml-2">Admin</Badge>}
          </div>
          <div className="flex items-center gap-3">
            {userEmail && <span className="text-sm text-muted-foreground hidden sm:inline">{userEmail}</span>}
            <CartSheet
              cart={cart}
              vehicles={vehicles}
              cartCount={cartCount}
              onUpdate={updateCartQty}
              onCheckout={checkout}
            />
            <Button variant="ghost" size="sm" onClick={signOut}>
              <LogOut className="h-4 w-4 mr-1" /> Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold">Inventory</h1>
            <p className="text-sm text-muted-foreground">
              {vehicles.length} vehicle{vehicles.length === 1 ? "" : "s"} · {wishlist.length} in wishlist
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search make, model, category"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 w-72"
              />
            </div>
            <Button
              variant={showWishlistOnly ? "default" : "outline"}
              onClick={() => setShowWishlistOnly((v) => !v)}
            >
              <Heart className={`h-4 w-4 mr-1 ${showWishlistOnly ? "fill-current" : ""}`} />
              Wishlist
            </Button>
            {isAdmin && <VehicleFormDialog onSaved={invalidate} />}
          </div>
        </div>

        {isLoading ? (
          <p className="text-muted-foreground">Loading…</p>
        ) : filtered.length === 0 ? (
          <p className="text-muted-foreground">
            {showWishlistOnly ? "Your wishlist is empty." : "No vehicles found."}
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((v) => {
              const inWishlist = wishlistSet.has(v.id);
              return (
                <Card key={v.id} className="overflow-hidden flex flex-col">
                  <div className="relative aspect-[16/10] bg-muted">
                    <img
                      src={v.image_url || FALLBACK_IMG}
                      alt={`${v.make} ${v.model}`}
                      className="h-full w-full object-cover"
                      loading="lazy"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = FALLBACK_IMG;
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => toggleWishlist(v.id)}
                      aria-label={inWishlist ? "Remove from wishlist" : "Add to wishlist"}
                      className="absolute top-2 right-2 rounded-full bg-background/90 backdrop-blur p-2 shadow hover:bg-background transition"
                    >
                      <Heart
                        className={`h-4 w-4 ${inWishlist ? "fill-red-500 text-red-500" : "text-foreground"}`}
                      />
                    </button>
                    {v.quantity === 0 && (
                      <Badge variant="destructive" className="absolute bottom-2 left-2">
                        Sold out
                      </Badge>
                    )}
                  </div>
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <CardTitle className="text-lg">
                          {v.make} {v.model}
                        </CardTitle>
                        <Badge variant="outline" className="mt-1">{v.category}</Badge>
                      </div>
                      <div className="text-right">
                        <div className="text-lg font-semibold">
                          ${Number(v.price).toLocaleString()}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {v.quantity} in stock
                        </div>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-wrap gap-2 mt-auto">
                    <Button
                      size="sm"
                      onClick={() => purchase(v.id)}
                      disabled={v.quantity === 0}
                    >
                      {v.quantity === 0 ? "Sold out" : "Buy now"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => addToCart(v)}
                      disabled={v.quantity === 0}
                    >
                      <ShoppingCart className="h-4 w-4 mr-1" />
                      {cartMap.has(v.id) ? `In cart (${cartMap.get(v.id)!.quantity})` : "Add to cart"}
                    </Button>
                    {isAdmin && (
                      <>
                        <VehicleFormDialog vehicle={v} onSaved={invalidate} />
                        <RestockDialog onRestock={(amt) => restock(v.id, amt)} />
                        <Button size="sm" variant="destructive" onClick={() => remove(v.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

function VehicleFormDialog({
  vehicle,
  onSaved,
}: {
  vehicle?: Vehicle;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [make, setMake] = useState(vehicle?.make ?? "");
  const [model, setModel] = useState(vehicle?.model ?? "");
  const [category, setCategory] = useState(vehicle?.category ?? "");
  const [price, setPrice] = useState<string>(vehicle ? String(vehicle.price) : "");
  const [quantity, setQuantity] = useState<string>(vehicle ? String(vehicle.quantity) : "0");
  const [imageUrl, setImageUrl] = useState<string>(vehicle?.image_url ?? "");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = vehicleSchema.safeParse({
      make, model, category,
      price: Number(price),
      quantity: Number(quantity),
      image_url: imageUrl.trim(),
    });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);

    const payload = {
      ...parsed.data,
      image_url: parsed.data.image_url ? parsed.data.image_url : null,
    };

    setBusy(true);
    if (vehicle) {
      const { error } = await supabase.from("vehicles").update(payload).eq("id", vehicle.id);
      if (error) toast.error(error.message);
      else { toast.success("Vehicle updated"); onSaved(); setOpen(false); }
    } else {
      const { error } = await supabase.from("vehicles").insert(payload);
      if (error) toast.error(error.message);
      else { toast.success("Vehicle added"); onSaved(); setOpen(false); }
    }
    setBusy(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {vehicle ? (
          <Button size="sm" variant="outline"><Pencil className="h-4 w-4" /></Button>
        ) : (
          <Button><Plus className="h-4 w-4 mr-1" /> Add vehicle</Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{vehicle ? "Update vehicle" : "Add vehicle"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Make</Label>
              <Input value={make} onChange={(e) => setMake(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label>Model</Label>
              <Input value={model} onChange={(e) => setModel(e.target.value)} required />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Category</Label>
            <Input value={category} onChange={(e) => setCategory(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Price</Label>
              <Input type="number" min="0" step="0.01" value={price}
                onChange={(e) => setPrice(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label>Quantity</Label>
              <Input type="number" min="0" step="1" value={quantity}
                onChange={(e) => setQuantity(e.target.value)} required />
            </div>
          </div>
          <div className="space-y-1">
            <Label>Image URL (optional)</Label>
            <Input
              type="url"
              placeholder="https://…"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : vehicle ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RestockDialog({ onRestock }: { onRestock: (amt: number) => void }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("1");
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary"><PackagePlus className="h-4 w-4" /></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Restock vehicle</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <Label>Amount to add</Label>
          <Input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <DialogFooter>
          <Button
            onClick={() => {
              const n = parseInt(amount, 10);
              if (!Number.isFinite(n) || n <= 0) return toast.error("Enter a positive amount");
              onRestock(n);
              setOpen(false);
            }}
          >
            Restock
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CartSheet({
  cart,
  vehicles,
  cartCount,
  onUpdate,
  onCheckout,
}: {
  cart: { id: string; vehicle_id: string; quantity: number }[];
  vehicles: Vehicle[];
  cartCount: number;
  onUpdate: (itemId: string, qty: number) => void;
  onCheckout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const vMap = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);
  const total = cart.reduce((s, c) => {
    const v = vMap.get(c.vehicle_id);
    return s + (v ? Number(v.price) * c.quantity : 0);
  }, 0);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="relative">
          <ShoppingCart className="h-4 w-4" />
          {cartCount > 0 && (
            <Badge className="absolute -top-2 -right-2 h-5 min-w-5 px-1 flex items-center justify-center rounded-full">
              {cartCount}
            </Badge>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent className="flex flex-col gap-0 p-0">
        <SheetHeader className="p-6 border-b">
          <SheetTitle>Your cart</SheetTitle>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {cart.length === 0 && (
            <p className="text-sm text-muted-foreground">Your cart is empty.</p>
          )}
          {cart.map((item) => {
            const v = vMap.get(item.vehicle_id);
            if (!v) return null;
            return (
              <div key={item.id} className="flex gap-3">
                <img
                  src={v.image_url || FALLBACK_IMG}
                  alt={`${v.make} ${v.model}`}
                  className="h-16 w-24 rounded object-cover bg-muted"
                />
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{v.make} {v.model}</div>
                  <div className="text-sm text-muted-foreground">
                    ${Number(v.price).toLocaleString()}
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-7 w-7"
                      onClick={() => onUpdate(item.id, item.quantity - 1)}
                    >
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-6 text-center text-sm">{item.quantity}</span>
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-7 w-7"
                      onClick={() => onUpdate(item.id, item.quantity + 1)}
                      disabled={item.quantity >= v.quantity}
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 ml-auto"
                      onClick={() => onUpdate(item.id, 0)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <SheetFooter className="border-t p-6 flex-col gap-3 sm:flex-col">
          <div className="flex w-full items-center justify-between">
            <span className="text-sm text-muted-foreground">Total</span>
            <span className="text-lg font-semibold">${total.toLocaleString()}</span>
          </div>
          <Button
            className="w-full"
            disabled={cart.length === 0}
            onClick={() => { onCheckout(); setOpen(false); }}
          >
            Checkout
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
