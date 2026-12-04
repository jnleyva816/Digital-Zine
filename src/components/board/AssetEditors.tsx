import { assetLabel } from "./board-utils";
import { PhotoEditor } from "./PhotoEditor";
import { RecipeEditor } from "./RecipeEditor";
import type { BoardAsset } from "./types";
import type { AssetActions } from "./useAssetActions";

/** The board's photo editor and recipe editor, for whichever photo asked for one (DIG-155). */
export function AssetEditors({
  assets,
  findAsset,
  usedIn,
  actions,
}: {
  assets: BoardAsset[];
  findAsset: (id: string) => BoardAsset | undefined;
  usedIn: Record<string, string[]>;
  actions: AssetActions;
}) {
  const { photoEditId, setPhotoEditId, editingId, setEditingId, foundRecipes, savedRecipes } = actions;
  const photoEditingIndex = assets.findIndex((a) => a.id === photoEditId);
  const photoEditing = findAsset(photoEditId ?? "") ?? null;
  const editingIndex = assets.findIndex((a) => a.id === editingId);
  const editing = findAsset(editingId ?? "") ?? null;

  return (
    <>
      {photoEditing ? (
        <PhotoEditor
          open
          label={assetLabel(photoEditing, photoEditingIndex)}
          src={photoEditing.publicUrl}
          blurDataUrl={photoEditing.blurDataUrl}
          dims={photoEditing.width && photoEditing.height ? { width: photoEditing.width, height: photoEditing.height } : null}
          initial={photoEditing.edit}
          usedIn={usedIn[photoEditing.id] ?? []}
          onClose={() => setPhotoEditId(null)}
          onSave={(edit) => actions.savePhotoEdit(photoEditing, edit)}
        />
      ) : null}

      <RecipeEditor
        open={editing !== null}
        assetLabel={editing ? assetLabel(editing, editingIndex) : ""}
        initial={editing?.recipe ?? null}
        prefill={editing && !editing.recipe ? (foundRecipes[editing.id] ?? null) : null}
        onClose={() => setEditingId(null)}
        onSave={(recipe) => (editing ? actions.saveRecipe(editing.id, recipe) : Promise.resolve(null))}
        savedRecipes={savedRecipes}
        linkedRecipeId={editing?.recipeId ?? null}
        onLink={(recipeId) => (editing ? actions.linkRecipe(editing.id, recipeId) : Promise.resolve(null))}
        onSaveToLibrary={(recipe) => (editing ? actions.saveRecipeToLibrary(editing.id, recipe) : Promise.resolve(null))}
      />
    </>
  );
}
