import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import { Button, Field, Modal, inputCls } from './ui';
import { StageTimeline } from '../views/Goals';
import { showToast } from './Toast';

const Optional = () => <span className="float-right font-normal text-zinc-400">Facultatif</span>;

/** Nouveau palier de vie / modifier : nom, « Comment sauras-tu que tu y es ? » (facultatif), aperçu du parcours. */
export default function StageFormModal({ stage, onClose }) {
  const { state, actions } = useStore();
  const { navigate, route } = useUI();
  const editing = Boolean(stage);
  const [title, setTitle] = useState(stage?.title || '');
  const [howKnow, setHowKnow] = useState(stage?.howKnow || '');
  const stages = state.stages || [];
  const preview = editing ? stages.map((s) => (s.id === stage.id ? { ...s, title: title || s.title } : s)) : [...stages, { id: '_new', title: title.trim() || 'Nouveau palier', order: 1e9, passedAt: null }];

  const submit = (e) => {
    e?.preventDefault();
    if (!title.trim()) return;
    if (editing) actions.updateStage(stage.id, { title: title.trim(), howKnow: howKnow.trim() });
    else actions.addStage({ title, howKnow });
    onClose();
  };
  const remove = () => {
    const n = state.goals.filter((g) => g.stageId === stage.id).length;
    if (!window.confirm(`Supprimer le palier « ${stage.title} » ?${n ? ` ${n} objectif(s) lié(s) resteront, sans palier.` : ''}`)) return;
    const copy = stage;
    const linked = state.goals.filter((g) => g.stageId === stage.id).map((g) => g.id);
    actions.deleteStage(stage.id);
    onClose();
    if (route.view === 'stage') navigate('goals');
    showToast('Palier supprimé', () => {
      actions.restoreStage(copy);
      for (const id of linked) actions.updateGoal(id, { stageId: copy.id });
    });
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? 'Modifier le palier' : 'Palier de vie'}
      footer={
        <>
          {editing && (
            <Button variant="ghost" className="mr-auto text-red-600" onClick={remove}>
              <Trash2 className="h-4 w-4" /> Supprimer
            </Button>
          )}
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" disabled={!title.trim()} onClick={submit}>
            {editing ? 'Enregistrer' : 'Ajouter le palier'}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Nom du palier">
          <input className={inputCls} value={title} maxLength={120} autoFocus={!editing} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. : Publier ma première application" />
        </Field>
        <Field label={<>Comment sauras-tu que tu y es ? <Optional /></>}>
          <textarea rows={3} className={inputCls} value={howKnow} onChange={(e) => setHowKnow(e.target.value)} placeholder="Ex. : l’application est disponible sur les boutiques." />
        </Field>
        <div>
          <div className="text-sm font-bold">Dans mon parcours</div>
          <p className="text-[11px] text-zinc-500">Sans date ni âge : {editing ? 'l’ordre se change avec les deux flèches de l’onglet Objectifs.' : 'le nouveau palier se place à la fin ; tu pourras changer l’ordre ensuite.'}</p>
          <StageTimeline stages={preview} highlightId={editing ? stage.id : '_new'} compact />
        </div>
      </form>
    </Modal>
  );
}
