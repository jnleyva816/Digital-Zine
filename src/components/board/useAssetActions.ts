import { useState } from "react";
import type { FoundRecipe } from "@/lib/fuji/fuji-makernote";
import type { PhotoEdit } from "@/lib/board/photo-edit";
import type { SavedRecipe } from "@/lib/fuji/recipe-library";
import type { RecipeData } from "@/lib/zine/types";
import { assetLabel } from "./board-utils";
import { readApiError, toBoardAsset, type BoardAsset } from "./types";

const OFFLINE = "Could not reach the server. Check your connection and try again.";
type ApiAsset = Parameters<typeof toBoardAsset>[0];

async function patchAsset(id: string, body: unknown) {
  return fetch(`/api/assets/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/**
 * What can be done to one photo on the board (DIG-155): retry processing, its recipe and the recipe
 * library, its crop, its name, moving it to another board, and deleting it, with the state of the
 * editors and confirmations that ask for each.
 */
export function useAssetActions({
  initialSavedRecipes,
  otherBoards,
  findAsset,
  updateAsset,
  dropAsset,
  onRemoved,
  announce,
  setError,
}: {
  initialSavedRecipes: SavedRecipe[];
  otherBoards: { id: string; name: string }[];
  findAsset: (id: string) => BoardAsset | undefined;
  /** Changes a photo wherever the board keeps it. */
  updateAsset: (id: string, change: (asset: BoardAsset) => BoardAsset) => void;
  /** Takes a photo off the board. */
  dropAsset: (id: string) => void;
  /** A photo left the board: deleted, or moved to another board (which keeps its bytes in the account). */
  onRemoved: (asset: BoardAsset, movedAway: boolean) => void;
  announce: (message: string) => void;
  setError: (message: string | null) => void;
}) {
  const [savedRecipes, setSavedRecipes] = useState<SavedRecipe[]>(initialSavedRecipes);
  /** Recipes read from a photo at upload, held until the creator names and saves one. */
  const [foundRecipes, setFoundRecipes] = useState<Record<string, FoundRecipe>>({});
  const [movingId, setMovingId] = useState<string | null>(null);
  const [namingId, setNamingId] = useState<string | null>(null);
  const [photoEditId, setPhotoEditId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  function rememberFound(id: string, recipe: FoundRecipe) {
    setFoundRecipes((prev) => ({ ...prev, [id]: recipe }));
  }

  function forgetFound(id: string) {
    setFoundRecipes((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  async function retryProcessing(asset: BoardAsset) {
    setError(null);
    try {
      const res = await fetch(`/api/assets/${encodeURIComponent(asset.id)}/process`, { method: "POST" });
      if (!res.ok) throw new Error(await readApiError(res, "Could not retry processing."));
      const body = (await res.json()) as { asset: ApiAsset };
      const updated = toBoardAsset(body.asset);
      updateAsset(asset.id, (a) => ({ ...a, ...updated, recipe: a.recipe }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not retry processing.");
    }
  }

  async function saveRecipe(assetId: string, recipe: RecipeData | null): Promise<string | null> {
    try {
      const res = await patchAsset(assetId, recipe ? { kind: "recipe", recipe } : { kind: "photo", recipe: null });
      if (!res.ok) return await readApiError(res, "Could not save the recipe.");
      const body = (await res.json()) as { asset: ApiAsset };
      const updated = toBoardAsset(body.asset);
      updateAsset(assetId, () => updated);
      forgetFound(assetId);
      setEditingId(null);
      announce(recipe ? "Recipe saved." : "Recipe removed.");
      return null;
    } catch {
      return OFFLINE;
    }
  }

  /** Links a photo to a saved recipe, or unlinks it with null (DIG-24). */
  async function linkRecipe(assetId: string, recipeId: string | null): Promise<string | null> {
    try {
      const res = await patchAsset(assetId, { recipeId });
      if (!res.ok) return await readApiError(res, "Could not use the saved recipe.");
      const updated = toBoardAsset(((await res.json()) as { asset: ApiAsset }).asset);
      updateAsset(assetId, (a) => ({ ...a, kind: updated.kind, recipe: updated.recipe, recipeId: updated.recipeId }));
      setSavedRecipes((prev) =>
        prev.map((r) => {
          const before = findAsset(assetId)?.recipeId;
          if (r.id === recipeId) return { ...r, photoCount: r.photoCount + 1 };
          if (r.id === before) return { ...r, photoCount: Math.max(0, r.photoCount - 1) };
          return r;
        })
      );
      forgetFound(assetId);
      setEditingId(null);
      announce(recipeId ? "Saved recipe used." : "Recipe unlinked. This photo keeps its own copy.");
      return null;
    } catch {
      return OFFLINE;
    }
  }

  /** Saves a photo's recipe to the library and links the photo to it (DIG-24). */
  async function saveRecipeToLibrary(assetId: string, recipe: RecipeData): Promise<string | null> {
    try {
      const res = await fetch("/api/recipes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipe, linkAssetId: assetId }),
      });
      if (!res.ok) return await readApiError(res, "Could not save the recipe to your library.");
      const { recipe: saved } = (await res.json()) as { recipe: SavedRecipe };
      setSavedRecipes((prev) => [...prev, saved].sort((a, b) => a.recipe.name.localeCompare(b.recipe.name)));
      updateAsset(assetId, (a) => ({ ...a, kind: "recipe", recipe: saved.recipe, recipeId: saved.id }));
      setEditingId(null);
      announce(`“${saved.recipe.name}” saved to your recipes.`);
      return null;
    } catch {
      return OFFLINE;
    }
  }

  async function deleteAsset(asset: BoardAsset, index: number) {
    setBusyId(asset.id);
    setError(null);
    try {
      const res = await fetch(`/api/assets/${encodeURIComponent(asset.id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await readApiError(res, "Could not delete the photo."));
      dropAsset(asset.id);
      onRemoved(asset, false);
      forgetFound(asset.id);
      announce(`${assetLabel(asset, index)} deleted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the photo.");
    } finally {
      setBusyId(null);
      setConfirmDeleteId(null);
    }
  }

  async function savePhotoEdit(asset: BoardAsset, edit: PhotoEdit | null): Promise<string | null> {
    try {
      const res = await patchAsset(asset.id, { edit });
      if (!res.ok) return await readApiError(res, "Could not save the edit.");
      const body = (await res.json()) as { asset: ApiAsset };
      const updated = toBoardAsset(body.asset);
      // The response may carry a size read for the first time, which crops need.
      updateAsset(asset.id, (a) => ({ ...a, edit: updated.edit, width: updated.width, height: updated.height }));
    } catch {
      return OFFLINE;
    }
    setPhotoEditId(null);
    announce(edit ? "Photo edit saved." : "Photo edit reset.");
    return null;
  }

  async function saveName(asset: BoardAsset, name: string | null): Promise<string | null> {
    try {
      const res = await patchAsset(asset.id, { name });
      if (!res.ok) return await readApiError(res, "Could not save the name.");
    } catch {
      return OFFLINE;
    }
    updateAsset(asset.id, (a) => ({ ...a, name }));
    setNamingId(null);
    announce(name ? `Photo named “${name}”.` : "Photo name cleared.");
    return null;
  }

  async function moveAsset(asset: BoardAsset, index: number, targetId: string): Promise<string | null> {
    try {
      const res = await patchAsset(asset.id, { boardId: targetId });
      if (!res.ok) return await readApiError(res, "Could not move the photo.");
    } catch {
      return OFFLINE;
    }
    const target = otherBoards.find((b) => b.id === targetId);
    dropAsset(asset.id);
    onRemoved(asset, true);
    forgetFound(asset.id);
    setMovingId(null);
    announce(`${assetLabel(asset, index)} moved to ${target?.name ?? "another board"}.`);
    return null;
  }

  return {
    savedRecipes,
    foundRecipes,
    rememberFound,
    hasFoundRecipe: (asset: BoardAsset) => !asset.recipe && Boolean(foundRecipes[asset.id]),
    movingId,
    setMovingId,
    namingId,
    setNamingId,
    photoEditId,
    setPhotoEditId,
    editingId,
    setEditingId,
    confirmDeleteId,
    setConfirmDeleteId,
    busyId,
    retryProcessing,
    saveRecipe,
    linkRecipe,
    saveRecipeToLibrary,
    deleteAsset,
    savePhotoEdit,
    saveName,
    moveAsset,
  };
}

export type AssetActions = ReturnType<typeof useAssetActions>;
