import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { placeName, supplyChainFor } from '../data';
import { EvidenceDrawer } from '../features/evidence';
import {
  buildJourney,
  journeyReducer,
  readerPosition,
  useJourney,
  type JourneyAction,
  type JourneyStep,
} from '../features/journey';
import { focusLandmark, LANDMARK_WAIT_MS } from '../shell/sections';
import { StudyContents } from '../shell/StudyContents';

import { buildDossier, overviewRows } from './chapterModel';
import { stepHash } from './hash';
import { Masthead } from './Masthead';
import styles from './Page.module.css';
import { disputeMatrix, disputesForPart } from './sections/disputes';
import { buildStageGlobe, Stage } from './Stage';
import { chapterNodeId, stageView } from './stageView';
import { pushFindingLink, useFindingLink } from './useFindingLink';
import { useStepHash } from './useStepHash';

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
  allClaimIds?: string[];
  title: string;
}

/** The step announcement follows the same part/question model as the visible navigator. */
export function stepAnnouncement(steps: readonly JourneyStep[], index: number): string {
  const step = steps[index];
  if (step === undefined) {
    return '';
  }
  const position = readerPosition(steps, index);
  if (position === null)
    return step.kind === 'intro'
      ? 'Explore the parts'
      : step.kind === 'overview'
        ? 'Build overview'
        : step.title;
  const question = step.kind === 'materials' ? 'Materials' : 'Maker and factory';
  return `Part ${position.part} of ${position.total}: ${step.title}, ${question}`;
}

interface ProductPageProps {
  bundle: Bundle;
  /** Base URL of the deployed site, with a trailing slash. */
  baseUrl: string;
  /** Clean recording composition with explicit preview playback. */
  record: boolean;
}

function productBase(baseUrl: string, id: string): string {
  return `${baseUrl}products/${encodeURIComponent(id)}/`;
}

/**
 * The product page. Findings and views change only after a reader action.
 */
export function ProductPage({ bundle, baseUrl, record }: ProductPageProps) {
  const steps = useMemo(() => buildJourney(bundle), [bundle]);
  const stepIds = useMemo(() => steps.map((item) => item.id), [steps]);
  const reducer = useMemo(() => journeyReducer(steps), [steps]);
  const { state, step, dispatch: dispatchJourney } = useJourney(steps);
  const claims = useMemo(
    () => new Map<string, Claim>(bundle.claims.map((claim) => [claim.id, claim])),
    [bundle],
  );
  const globeRef = useRef<GlobeHandle>(null);
  const illustrationRef = useRef<IllustrationHandle>(null);
  const exploreFocusFrame = useRef<number | null>(null);
  const pageMounted = useRef(true);
  useEffect(() => {
    pageMounted.current = true;
    return () => {
      pageMounted.current = false;
      if (exploreFocusFrame.current !== null) {
        window.cancelAnimationFrame(exploreFocusFrame.current);
        exploreFocusFrame.current = null;
      }
    };
  }, []);
  useStepHash({ stepIds, currentId: step.id, dispatch: dispatchJourney, enabled: !record });

  const [pick, setPick] = useState<string | null>(null);
  const [linkFeedback, setLinkFeedback] = useState('');
  const [returnTarget, setReturnTarget] = useState<{ offset: number; section: string } | null>(
    null,
  );
  const partIds = useMemo(
    () => bundle.nodes.filter((node) => node.kind === 'component').map((node) => node.id),
    [bundle],
  );
  const claimIds = useMemo(() => bundle.claims.map((claim) => claim.id), [bundle]);
  const [evidence, setEvidence] = useState<EvidenceRequest | null>(null);
  // The drawer is mounted on the first open, so its chunk loads then, and stays mounted after that.
  const [drawerMounted, setDrawerMounted] = useState(false);
  const announcement = stepAnnouncement(steps, state.index);
  // The control that opened the evidence drawer, so closing it returns focus there (WCAG 2.4.3).
  const openerRef = useRef<HTMLElement | null>(null);
  // Counts the reader's part selections. Each one scrolls the dossier into view, even a repeat.
  const [dossierRequest, setDossierRequest] = useState(0);
  // Set by a selection made from the parts table or the matrix, and read once the dossier is in the page.
  const revealPending = useRef(false);

  // A manual part selection stays put until the reader chooses another part or question.
  const pickedNodeId = pick;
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

  const returnFromDossier = useCallback(() => {
    if (returnTarget === null) return;
    const section = document.getElementById(returnTarget.section);
    if (section === null) return;
    window.scrollTo({
      top: section.getBoundingClientRect().top + window.scrollY + returnTarget.offset,
      behavior: 'auto',
    });
    section.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [returnTarget]);
  const returnAction =
    returnTarget === null
      ? undefined
      : {
          label:
            returnTarget.section === 'disagreements'
              ? 'Back to build differences'
              : 'Back to parts',
          onClick: returnFromDossier,
        };

  /**
   * Every change the reader makes goes through here. A step change is announced in words and gets a
   * history entry, so Back returns to the previous finding.
   */
  const readerDispatch = useCallback(
    (action: JourneyAction) => {
      const next = reducer(state, action);
      if (next.index !== state.index) {
        setPick(null);
      }
      dispatchJourney(action);
      if (next.index !== state.index) {
        // Navigation lives below the figure. Bring the new answer into view after its render.
        if (exploreFocusFrame.current !== null) {
          window.cancelAnimationFrame(exploreFocusFrame.current);
        }
        exploreFocusFrame.current = window.requestAnimationFrame(() => {
          exploreFocusFrame.current = null;
          if (!pageMounted.current) return;
          void focusLandmark('explore', LANDMARK_WAIT_MS, 'auto');
        });
        if (!record) {
          const target = steps[next.index];
          if (target !== undefined) {
            pushFindingLink(null, null, stepHash(target.id));
          }
        }
      }
    },
    [dispatchJourney, record, reducer, state, steps],
  );

  const openEvidence = useCallback(
    (claimIds: string[], title: string, allClaimIds: string[] = claimIds) => {
      const active = document.activeElement;
      openerRef.current = active instanceof HTMLElement ? active : null;
      setDrawerMounted(true);
      setEvidence({ claimIds, allClaimIds, title });
    },
    [],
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
      const index = steps.findIndex((item) => item.kind === 'part' && item.nodeId === nodeId);
      if (index >= 0) {
        setPick(null);
        dispatchJourney({ type: 'goto', index });
        pushFindingLink(nodeId, null, stepHash(steps[index]?.id ?? step.id));
        return;
      }
      setPick(nodeId);
      pushFindingLink(nodeId);
    },
    [dispatchJourney, steps, step.id],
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
      setPick(nodeId);
      pushFindingLink(nodeId);
      openEvidence(node.claim_ids, node.label);
    },
    [bundle, openEvidence, selectNode, steps],
  );

  /** A part chosen from the page (the table or the matrix): its dossier opens and is scrolled to. */
  const selectPart = useCallback(
    (nodeId: string) => {
      const section =
        document.activeElement?.closest('section') ?? document.getElementById('parts');
      setReturnTarget({
        offset: -(section?.getBoundingClientRect().top ?? 0),
        section: section?.id ?? 'parts',
      });
      revealPending.current = true;
      selectNode(nodeId);
      setDossierRequest((count) => count + 1);
    },
    [selectNode],
  );

  useFindingLink({
    parts: partIds,
    claims: claimIds,
    enabled: !record,
    onRestore: ({ part, claim }) => {
      const subject = bundle.nodes.find((node) => node.id === claims.get(claim ?? '')?.subject_id);
      // Component evidence determines the selected component when a stale URL pairs different IDs.
      const restoredPart = subject?.kind === 'component' ? subject.id : part;
      const index =
        restoredPart === null
          ? -1
          : steps.findIndex((item) => item.kind === 'part' && item.nodeId === restoredPart);
      if (index >= 0) {
        setPick(null);
        dispatchJourney({ type: 'goto', index });
      } else {
        setPick(restoredPart);
      }
      if (claim !== null) {
        setDrawerMounted(true);
        const title =
          bundle.nodes.find((node) => node.id === restoredPart)?.label ??
          subject?.label ??
          'Finding';
        setEvidence({ claimIds: [claim], allClaimIds: [claim], title });
      } else {
        setEvidence(null);
      }
    },
  });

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
  const shareView = useCallback(() => {
    const url = new URL(window.location.href);
    if (chapterId !== null) url.searchParams.set('part', chapterId);
    url.searchParams.delete('claim');
    const clipboard = (navigator as Partial<Navigator>).clipboard;
    if (clipboard === undefined) {
      setLinkFeedback('Copy the address from your browser');
      return;
    }
    void clipboard.writeText(url.href).then(
      () => {
        setLinkFeedback('Link copied');
      },
      () => {
        setLinkFeedback('Copy the address from your browser');
      },
    );
  }, [chapterId]);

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
        <div className={styles['firstScreen']}>
          <Masthead bundle={bundle} />

          <StudyContents />

          <div id="explore">
            <Stage
              bundle={bundle}
              svgUrl={svgUrl}
              steps={steps}
              step={step}
              state={state}
              dispatch={readerDispatch}
              view={view}
              globe={globe}
              announcement={announcement}
              onSelectNode={selectIllustrationPart}
              onSelectPlace={selectPlace}
              onOpenEvidence={openEvidence}
              onShare={shareView}
              illustrationRef={illustrationRef}
              globeRef={globeRef}
              controlsId={CONTROLS_ID}
            />
          </div>
        </div>
        <span role="status">{linkFeedback}</span>

        <Suspense fallback={null}>
          {dossier !== null && (
            <PartDossier
              bundle={bundle}
              dossier={dossier}
              disputes={partDisputes}
              onOpenEvidence={openEvidence}
              returnAction={returnAction}
              revealRequest={dossierRequest}
              onShown={onDossierShown}
            />
          )}

          {dossier === null && (
            <OverviewDossier
              rows={overview}
              onSelectNode={selectPart}
              onOpenEvidence={openEvidence}
              returnAction={returnAction}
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
            allClaimIds={evidence?.allClaimIds}
            title={evidence?.title}
            onClose={closeEvidence}
          />
        </Suspense>
      )}
    </>
  );
}
