import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react';

import { placeName, supplyChainFor } from '../data';
import { EvidenceDrawer, GapsPanel } from '../features/evidence';
import {
  beatOf,
  buildJourney,
  journeyReducer,
  useJourney,
  type JourneyAction,
  type JourneyStep,
} from '../features/journey';

import { buildDossier, overviewRows } from './chapterModel';
import { Masthead } from './Masthead';
import styles from './Page.module.css';
import { disputeMatrix, disputesForPart } from './sections/disputes';
import { buildStageGlobe, Stage } from './Stage';
import { chapterNodeId, stageView } from './stageView';
import { pushStepHash, useStepHash } from './useStepHash';

/** The recording composition is its own chunk: a reader who never records does not download it. */
const RecordView = lazy(() =>
  import('./record/RecordView').then((module) => ({ default: module.RecordView })),
);
/**
 * The dossier and the sections below the stage are read after the journey, so they are their own chunks. The
 * entry carries the stage and the first screen only.
 */

const PartDossier = lazy(() =>
  import('./Chapter').then((module) => ({ default: module.PartDossier })),
);
const OverviewDossier = lazy(() =>
  import('./Chapter').then((module) => ({ default: module.OverviewDossier })),
);
const Method = lazy(() => import('./Method').then((module) => ({ default: module.Method })));
const Bibliography = lazy(() =>
  import('./sections/Bibliography').then((module) => ({ default: module.Bibliography })),
);
const DisputeMatrixSection = lazy(() =>
  import('./sections/DisputeMatrix').then((module) => ({ default: module.DisputeMatrixSection })),
);
const PartsTable = lazy(() =>
  import('./sections/PartsTable').then((module) => ({ default: module.PartsTable })),
);

import type { Bundle, Claim } from '../contract/types';
import type { GlobeHandle } from '../features/globe';
import type { IllustrationHandle } from '../features/illustration';

const DEFAULT_INTERVAL_MS = 6000;

/**
 * Scrolls a section into view and focuses its heading, so a keyboard reader lands in it. Where the
 * engine has no scrollIntoView (jsdom has none), the section is only focused.
 */
function revealSection(id: string): void {
  const target = document.getElementById(id);
  if (target === null) {
    return;
  }
  if (typeof Reflect.get(target, 'scrollIntoView') === 'function') {
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }
  target.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
}
/** The journey's controls. The shell's skip link on an item page points here. */
export const CONTROLS_ID = 'journey-controls';

interface EvidenceRequest {
  claimIds: string[];
  title: string;
}

/** The step announcement a reader hears: "Step 5 of 11: Frame, who makes it". */
export function stepAnnouncement(steps: readonly JourneyStep[], index: number): string {
  const step = steps[index];
  if (step === undefined) {
    return '';
  }
  const beat =
    step.kind === 'part' || step.kind === 'materials' ? `, ${beatOf(step).toLowerCase()}` : '';
  return `Step ${index + 1} of ${steps.length}: ${step.title}${beat}`;
}

interface ProductPageProps {
  bundle: Bundle;
  /** Base URL of the deployed site, with a trailing slash. */
  baseUrl: string;
  /** Clean recording view: no top bar or footer, autoplays and loops. */
  record: boolean;
}

function productBase(baseUrl: string, id: string): string {
  return `${baseUrl}products/${encodeURIComponent(id)}/`;
}

/**
 * The product page. The journey is paused until the reader starts it. Playback, and the globe's
 * turning and the flow of its lines, stop when the reader pauses the journey or opens evidence.
 */
export function ProductPage({ bundle, baseUrl, record }: ProductPageProps) {
  const steps = useMemo(() => buildJourney(bundle), [bundle]);
  const stepIds = useMemo(() => steps.map((item) => item.id), [steps]);
  const reducer = useMemo(() => journeyReducer(steps), [steps]);
  const {
    state,
    step,
    dispatch: dispatchJourney,
  } = useJourney(steps, {
    intervalMs: DEFAULT_INTERVAL_MS,
  });
  const claims = useMemo(
    () => new Map<string, Claim>(bundle.claims.map((claim) => [claim.id, claim])),
    [bundle],
  );
  const globeRef = useRef<GlobeHandle>(null);
  const illustrationRef = useRef<IllustrationHandle>(null);
  useStepHash({ stepIds, currentId: step.id, dispatch: dispatchJourney, enabled: !record });

  const [pick, setPick] = useState<{ nodeId: string; index: number } | null>(null);
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);
  // The drawer is mounted on the first open, so its chunk loads then, and stays mounted after that.
  const [drawerMounted, setDrawerMounted] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  // The control that opened the evidence drawer, so closing it returns focus there (WCAG 2.4.3).
  const openerRef = useRef<HTMLElement | null>(null);
  // Counts the reader's part selections. Each one scrolls the dossier into view, even a repeat.
  const [dossierRequest, setDossierRequest] = useState(0);
  // Set by a selection made from the parts table or the matrix, and read once the dossier is in the page.
  const revealPending = useRef(false);

  // A reader's pick applies to the step it was made on. Moving on clears it.
  const pickedNodeId = pick !== null && pick.index === state.index ? pick.nodeId : null;
  const view = useMemo(() => stageView(bundle, step, pickedNodeId), [bundle, step, pickedNodeId]);
  const globe = useMemo(() => buildStageGlobe(bundle, view), [bundle, view]);
  const chapterId = view.focusNodeId ?? chapterNodeId(steps, state.index);
  const dossier = useMemo(
    () => (chapterId === null ? null : buildDossier(bundle, chapterId, claims)),
    [bundle, chapterId, claims],
  );
  const matrix = useMemo(() => disputeMatrix(bundle), [bundle]);
  const partDisputes = useMemo(
    () => (chapterId === null ? [] : disputesForPart(matrix, chapterId)),
    [matrix, chapterId],
  );
  const overview = useMemo(() => overviewRows(bundle), [bundle]);

  const onDossierShown = useCallback(() => {
    if (revealPending.current) {
      revealPending.current = false;
      revealSection('dossier');
    }
  }, []);

  /**
   * Every change the reader makes goes through here. A step change the reader made is announced in words,
   * and it is a history entry, so Back returns to the step before. A pause the reader made stops the globe.
   */
  const readerDispatch = useCallback(
    (action: JourneyAction) => {
      const next = reducer(state, action);
      dispatchJourney(action);
      if (action.type === 'toggle') {
        setUserPaused(state.playing);
      } else if (action.type === 'play') {
        setUserPaused(false);
      } else if (action.type === 'pause') {
        setUserPaused(true);
      }
      if (next.index !== state.index) {
        setAnnouncement(stepAnnouncement(steps, next.index));
        if (!record) {
          const target = steps[next.index];
          if (target !== undefined) {
            pushStepHash(target.id);
          }
        }
      }
    },
    [dispatchJourney, record, reducer, state, steps],
  );

  const openEvidence = useCallback(
    (claimIds: string[], title: string) => {
      // Opening evidence pauses playback, so the statement shown in the drawer stays the one behind it.
      const active = document.activeElement;
      openerRef.current = active instanceof HTMLElement ? active : null;
      dispatchJourney({ type: 'pause' });
      setDrawerMounted(true);
      setEvidence({ claimIds, title });
    },
    [dispatchJourney],
  );

  const closeEvidence = useCallback(() => {
    setEvidence(null);
    const opener = openerRef.current;
    openerRef.current = null;
    // The drawer restores focus itself; this covers an opener that was re-rendered away while it was open.
    if (opener?.isConnected === true) {
      window.requestAnimationFrame(() => {
        if (opener.isConnected && document.activeElement?.tagName === 'BODY') {
          opener.focus({ preventScroll: true });
        }
      });
    }
  }, []);

  const selectNode = useCallback(
    (nodeId: string) => {
      dispatchJourney({ type: 'pause' });
      const index = steps.findIndex((item) => item.kind === 'part' && item.nodeId === nodeId);
      if (index >= 0) {
        setPick(null);
        readerDispatch({ type: 'goto', index });
        return;
      }
      setPick({ nodeId, index: state.index });
    },
    [dispatchJourney, readerDispatch, steps, state.index],
  );

  /**
   * An illustration part. A traced part opens its own step. A part with no trace is selected, so the
   * dossier below follows it, and its evidence opens: the hotspot does something, or it is not a button.
   */
  const selectIllustrationPart = useCallback(
    (nodeId: string) => {
      const traced = steps.some((item) => item.kind === 'part' && item.nodeId === nodeId);
      if (traced) {
        selectNode(nodeId);
        return;
      }
      const node = bundle.nodes.find((candidate) => candidate.id === nodeId);
      if (node === undefined) {
        return;
      }
      dispatchJourney({ type: 'pause' });
      setPick({ nodeId, index: state.index });
      openEvidence(node.claim_ids, node.label);
    },
    [bundle, dispatchJourney, openEvidence, selectNode, state.index, steps],
  );

  /** A part chosen from the page (the table or the matrix): its dossier opens and is scrolled to. */
  const selectPart = useCallback(
    (nodeId: string) => {
      revealPending.current = true;
      selectNode(nodeId);
      setDossierRequest((count) => count + 1);
    },
    [selectNode],
  );

  /** A place on the globe: its part's step opens, and the place's own statements open as evidence. */
  const selectPlace = useCallback(
    (placeId: string) => {
      const place = bundle.places.find((candidate) => candidate.id === placeId);
      if (place === undefined) {
        return;
      }
      const hero = bundle.hero_node_ids.find((heroId) => {
        const chain = supplyChainFor(bundle, heroId);
        const reached = new Set([
          heroId,
          ...chain.makers.map((node) => node.id),
          ...chain.sites.map((node) => node.id),
          ...chain.materials.map((node) => node.id),
        ]);
        return place.node_ids.some((id) => reached.has(id));
      });
      if (hero !== undefined) {
        selectNode(hero);
      }
      openEvidence(place.claim_ids, placeName(place.label));
    },
    [bundle, openEvidence, selectNode],
  );

  const bundleUrl = `${productBase(baseUrl, bundle.id)}bundle.json`;
  const svgUrl = `${productBase(baseUrl, bundle.id)}${bundle.illustration.asset}`;
  const motion = !userPaused;

  if (record) {
    // The recording is a composition of its own, not this page with its chrome hidden.
    return (
      <Suspense fallback={null}>
        <RecordView bundle={bundle} svgUrl={svgUrl} />
      </Suspense>
    );
  }

  return (
    <>
      <main id="main" tabIndex={-1} className={styles['page']}>
        <Masthead bundle={bundle} />

        <Stage
          bundle={bundle}
          svgUrl={svgUrl}
          steps={steps}
          step={step}
          state={state}
          dispatch={readerDispatch}
          view={view}
          globe={globe}
          motion={motion}
          announcement={announcement}
          onSelectNode={selectIllustrationPart}
          onSelectPlace={selectPlace}
          onOpenEvidence={openEvidence}
          illustrationRef={illustrationRef}
          globeRef={globeRef}
          controlsId={CONTROLS_ID}
        />

        <Suspense fallback={null}>
          {dossier !== null && (
            <PartDossier
              bundle={bundle}
              dossier={dossier}
              disputes={partDisputes}
              onOpenEvidence={openEvidence}
              revealRequest={dossierRequest}
              onShown={onDossierShown}
            />
          )}

          {dossier === null && (
            <OverviewDossier
              rows={overview}
              onSelectNode={selectPart}
              onOpenEvidence={openEvidence}
            />
          )}
        </Suspense>

        <Suspense fallback={null}>
          <DisputeMatrixSection
            matrix={matrix}
            activeNodeId={chapterId}
            onSelectPart={selectPart}
            onOpenEvidence={openEvidence}
          />

          <PartsTable
            bundle={bundle}
            activeNodeId={chapterId}
            onSelectPart={selectPart}
            onOpenEvidence={openEvidence}
          />
        </Suspense>

        <GapsPanel bundle={bundle} headingLevel={2} />

        <Suspense fallback={null}>
          <Bibliography bundle={bundle} onOpenEvidence={openEvidence} />

          <Method bundle={bundle} bundleUrl={bundleUrl} />
        </Suspense>
      </main>

      {drawerMounted && (
        <Suspense fallback={null}>
          <EvidenceDrawer
            bundle={bundle}
            claimIds={evidence?.claimIds ?? null}
            title={evidence?.title}
            onClose={closeEvidence}
          />
        </Suspense>
      )}
    </>
  );
}
