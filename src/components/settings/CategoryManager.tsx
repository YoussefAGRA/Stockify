import { useState, useRef, useEffect } from "react";
import { Plus, Pencil, Trash2, X, Check, Tag } from "lucide-react";
import { toast } from "sonner";
import { useCategories, useItems } from "@/hooks/useInventoryData";
import { useCreateCategory, useUpdateCategory, useDeleteCategory } from "@/hooks/useInventoryMutations";
import { z } from "zod";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export function CategoryManager() {
  const { t } = useTranslation("common");
  const { data: categories } = useCategories();
  const { data: items } = useItems();
  const createCat = useCreateCategory();
  const updateCat = useUpdateCategory();
  const deleteCat = useDeleteCategory();

  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string; itemCount: number } | null>(null);
  const [inlineError, setInlineError] = useState("");

  const addRef = useRef<HTMLInputElement>(null);
  const editRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (adding) addRef.current?.focus(); }, [adding]);
  useEffect(() => { if (editingId) editRef.current?.focus(); }, [editingId]);

  const itemCountMap = new Map<string, number>();
  items.forEach((i) => { if (i.categoryId) itemCountMap.set(i.categoryId, (itemCountMap.get(i.categoryId) ?? 0) + 1); });

  const categorySchema = z.object({
    name: z.string().trim().min(1, "Name is required").max(100, "Name is too long"),
  });

  const validate = (name: string, excludeId?: string): string | null => {
    const result = categorySchema.safeParse({ name });
    if (!result.success) {
      return result.error.issues[0]?.message ?? "Invalid category name";
    }
    
    const normalizedName = result.data.name.toLowerCase();
    const duplicateExists = categories.some(
      (category) =>
        category.id !== excludeId &&
        category.name.trim().toLowerCase() === normalizedName
    );

    if (duplicateExists) {
      return "Category already exists";
    }

    return null;
  };

  const handleAdd = () => {
    const err = validate(newName);
    if (err) { setInlineError(err); return; }
    createCat.mutate({ name: newName.trim(), description: "", parentId: null }, {
      onSuccess: () => { toast.success("Category created"); setNewName(""); setAdding(false); setInlineError(""); },
    });
  };

  const handleRename = () => {
    if (!editingId) return;
    const err = validate(editName, editingId);
    if (err) { setInlineError(err); return; }
    updateCat.mutate({ id: editingId, updates: { name: editName.trim() } }, {
      onSuccess: () => { toast.success("Category renamed"); setEditingId(null); setInlineError(""); },
    });
  };

  const handleDelete = () => {
    if (!deleteTarget) return;
    if (deleteTarget.itemCount > 0) {
      toast.error(`Cannot delete category "${deleteTarget.name}" because it contains ${deleteTarget.itemCount} items.`);
      setDeleteTarget(null);
      return;
    }
    deleteCat.mutate(deleteTarget.id, {
      onSuccess: () => { toast.success("Category deleted"); setDeleteTarget(null); },
    });
  };

  if (categories.length === 0 && !adding) {
    return (
      <EmptyState icon={Tag} title="No categories yet" description="Categories help organize your inventory items." actionLabel="Add Category" onAction={() => setAdding(true)} />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{categories.length} categories</p>
        <Button size="sm" variant="outline" onClick={() => { setAdding(true); setInlineError(""); }}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Category
        </Button>
      </div>

      <div className="divide-y divide-border rounded-lg border border-border">
        {adding && (
          <div className="flex items-center gap-2 p-3">
            <Input ref={addRef} value={newName} onChange={(e) => { setNewName(e.target.value); setInlineError(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") handleAdd(); if (e.key === "Escape") { setAdding(false); setInlineError(""); } }}
              placeholder="Category name…" className="h-8 text-sm" />
            <IconButton size="sm" variant="ghost" label={t("ui.saveCategory")} onClick={handleAdd}><Check className="h-4 w-4" /></IconButton>
            <IconButton size="sm" variant="ghost" label={t("ui.cancelCategoryCreation")} onClick={() => { setAdding(false); setInlineError(""); }}><X className="h-4 w-4" /></IconButton>
          </div>
        )}
        {inlineError && adding && <p className="px-3 pb-2 text-xs text-destructive">{inlineError}</p>}

        {categories.map((cat) => {
          const count = itemCountMap.get(cat.id) ?? 0;
          const isEditing = editingId === cat.id;

          return (
            <div key={cat.id} className="flex items-center justify-between gap-2 p-3">
              {isEditing ? (
                <div className="flex flex-1 items-center gap-2">
                  <Input ref={editRef} value={editName} onChange={(e) => { setEditName(e.target.value); setInlineError(""); }}
                    onKeyDown={(e) => { if (e.key === "Enter") handleRename(); if (e.key === "Escape") { setEditingId(null); setInlineError(""); } }}
                    className="h-8 text-sm" />
                  <IconButton size="sm" variant="ghost" label={t("ui.saveCategoryName")} onClick={handleRename}><Check className="h-4 w-4" /></IconButton>
                  <IconButton size="sm" variant="ghost" label={t("ui.cancelCategoryEdit")} onClick={() => { setEditingId(null); setInlineError(""); }}><X className="h-4 w-4" /></IconButton>
                  {inlineError && <span className="text-xs text-destructive">{inlineError}</span>}
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium truncate max-w-[200px]" title={cat.name}>{cat.name.length > 50 ? cat.name.slice(0, 50) + "…" : cat.name}</span>
                    <Badge variant="secondary" className="text-xs">{count} item{count !== 1 && "s"}</Badge>
                  </div>
                  <div className="flex items-center gap-1">
                    <IconButton size="sm" variant="ghost" label={t("ui.editNamed", { name: cat.name })} onClick={() => { setEditingId(cat.id); setEditName(cat.name); setInlineError(""); }}>
                      <Pencil className="h-3.5 w-3.5" />
                    </IconButton>
                    <IconButton size="sm" variant="ghost" label={t("ui.deleteNamed", { name: cat.name })} className="text-destructive" onClick={() => setDeleteTarget({ id: cat.id, name: cat.name, itemCount: count })}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{deleteTarget?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              {(deleteTarget?.itemCount ?? 0) > 0
                ? `Cannot delete this category because it contains ${deleteTarget!.itemCount} item${deleteTarget!.itemCount !== 1 ? "s" : ""}. Please reassign or delete these items first.`
                : "This category has no linked items. This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={handleDelete} 
              disabled={(deleteTarget?.itemCount ?? 0) > 0}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
