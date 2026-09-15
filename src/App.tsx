import { useMemo, useState } from 'react';
import { Sidebar, type PageKey } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { CommunityRadar } from './pages/CommunityRadar';
import { CommunityAnalysis } from './pages/CommunityAnalysis';
import { SeedUsers } from './pages/SeedUsers';
import { NetworkGraphPage } from './pages/NetworkGraphPage';
import { RippleSimulator } from './pages/RippleSimulator';
import { ActivationPlanPage } from './pages/ActivationPlanPage';
import { IntegrationPage } from './pages/IntegrationPage';
import { Dashboard } from './pages/Dashboard';
import { Growth } from './pages/Growth';
import { communities as allCommunities, routes as allRoutes, users as allUsers } from './data/generator';
import { usersForCommunity, routesForCommunity, communityRank } from './algorithms/scoring';
import { findBestSeedGroup } from './algorithms/seedOptimizer';
import type { SeedGroupResult, SimulationResult } from './types';
import { Menu } from 'lucide-react';

const PAGE_TITLES: Record<PageKey, string> = {
  dashboard: 'Overview',
  radar: 'Communities',
  analysis: 'Community Intelligence',
  seed: 'People',
  graph: 'Network',
  simulator: 'Simulation',
  plan: 'Activation',
  growth: 'Growth',
  integration: 'FellaRide Integration',
};

function App() {
  const communities = useMemo(() => communityRank(allCommunities), []);
  const [page, setPage] = useState<PageKey>('dashboard');
  const defaultCommunity = communities.find((community) => community.name === 'Campus Alpha') ?? communities[0];
  const defaultRoutes = defaultCommunity ? routesForCommunity(allRoutes, defaultCommunity.id) : [];
  const defaultUsers = defaultCommunity ? usersForCommunity(allUsers, defaultCommunity.id) : [];
  const [selectedCommunityId, setSelectedCommunityId] = useState<string | null>(defaultCommunity?.id ?? null);
  const [seedGroup, setSeedGroup] = useState<SeedGroupResult | null>(() => defaultCommunity && defaultUsers.length && defaultRoutes.length ? findBestSeedGroup(defaultUsers, defaultRoutes, 5) : null);
  const [simulationResult, setSimulationResult] = useState<SimulationResult | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const selectedCommunity = communities.find((c) => c.id === selectedCommunityId) ?? null;
  const communityRoutes = useMemo(() => selectedCommunityId ? routesForCommunity(allRoutes, selectedCommunityId) : [], [selectedCommunityId]);
  const communityUsers = useMemo(() => selectedCommunityId ? usersForCommunity(allUsers, selectedCommunityId) : [], [selectedCommunityId]);
  const priorityRoutes = communityRoutes.slice(0, 3);

  function handleSelectCommunity(id: string) {
    setSelectedCommunityId(id);
    setSeedGroup(null);
    setSimulationResult(null);
  }

  function handleSeedGroupComputed(result: SeedGroupResult) {
    setSeedGroup(result);
    setSimulationResult(null);
  }

  function handleUseDemoRecommendation() {
    if (!selectedCommunity || !communityUsers.length || !communityRoutes.length) {
      return;
    }

    const demoSeedGroup = findBestSeedGroup(communityUsers, communityRoutes, 5);
    setSeedGroup(demoSeedGroup);
    setSimulationResult(null);
    setPage('seed');
  }

  function handleNavigate(p: PageKey) {
    setPage(p);
    setMobileNavOpen(false);
  }

  return (
    <div className="flex h-screen" style={{ background: 'var(--bg)' }}>
      <div className="hidden md:flex">
        <Sidebar active={page} onNavigate={handleNavigate} />
      </div>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-30 md:hidden" onClick={() => setMobileNavOpen(false)}>
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.5)' }} />
          <div className="relative h-full w-64" onClick={(e) => e.stopPropagation()}>
            <Sidebar active={page} onNavigate={handleNavigate} />
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <div className="md:hidden flex items-center gap-3 px-4 py-3 border-b" style={{ borderColor: 'var(--border)' }}>
          <button onClick={() => setMobileNavOpen(true)} className="focus-ring">
            <Menu size={20} />
          </button>
          <span className="font-extrabold text-[18px] tracking-[-0.05em]">RideSpark</span>
        </div>

        <TopBar
          title={PAGE_TITLES[page]}
          community={selectedCommunity}
          communities={communities}
          onSelectCommunity={handleSelectCommunity}
        />

        <div className="flex-1 overflow-y-auto">
          {page === 'dashboard' && <Dashboard community={selectedCommunity} routes={communityRoutes} onAnalyze={() => handleNavigate('analysis')} onViewSeeds={() => handleNavigate('seed')} />}
          {page === 'radar' && (
            <CommunityRadar communities={communities} selectedId={selectedCommunityId} onSelect={handleSelectCommunity} />
          )}
          {page === 'analysis' && <CommunityAnalysis community={selectedCommunity} routes={communityRoutes} onFindPeople={() => handleNavigate('seed')} />}
          {page === 'seed' && (
            <SeedUsers
              candidates={communityUsers}
              communityRoutes={communityRoutes}
              onSeedGroupComputed={handleSeedGroupComputed}
              seedGroup={seedGroup}
              onViewNetwork={() => handleNavigate('graph')}
              onRunSimulation={() => handleNavigate('simulator')}
            />
          )}
          {page === 'graph' && (
            <NetworkGraphPage community={selectedCommunity} routes={communityRoutes} users={communityUsers} seedGroup={seedGroup} onRunSimulation={() => handleNavigate('simulator')} />
          )}
          {page === 'simulator' && (
            <RippleSimulator
              seedGroup={seedGroup}
              simulationResult={simulationResult}
              onSimulationResult={setSimulationResult}
              onNavigate={handleNavigate}
              onFindBestSeedGroup={handleUseDemoRecommendation}
            />
          )}
          {page === 'plan' && (
            <ActivationPlanPage
              community={selectedCommunity}
              topRoute={priorityRoutes[0] ?? communityRoutes[0] ?? null}
              seedGroup={seedGroup}
              onFindBestSeedGroup={handleUseDemoRecommendation}
              onViewGrowth={() => handleNavigate('growth')}
            />
          )}
          {page === 'growth' && <Growth community={selectedCommunity} seedGroup={seedGroup} simulationResult={simulationResult} />}
          {page === 'integration' && <IntegrationPage />}
        </div>
      </div>
    </div>
  );
}

export default App;
