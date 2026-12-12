import { useEffect, useState } from "react";
import styles from "../../app/thecodeprism-admin/admin.module.css";
import BlogEditor from "@/components/admin/BlogEditor";
import SettingsEditor from "@/components/admin/SettingsEditor";
import SkillsEditor from "./SkillsEditor";
import ExperienceEditor from "./ExperienceEditor";
import ProjectEditor from "./ProjectEditor";
import ProfileEditor from "./ProfileEditor";
import AnalyticsDashboard from "@/components/admin/AnalyticsDashboard";
import VaultEditor from "@/components/admin/VaultEditor";
import { LogOut, Settings, LayoutDashboard, FileText, User, Send, Clock, ShieldCheck, Cpu, Globe, Brain, History, HardDrive, Menu, X } from "lucide-react";

interface DashboardProps {
    activeTab: string;
    setActiveTab: (tab: string) => void;
    handleLogout: () => void;
    sharedConstraints: { userType: string, accessType: string } | null;
    sessionExpiry: number | null;
}

export default function Dashboard({ activeTab, setActiveTab, handleLogout, sharedConstraints, sessionExpiry }: DashboardProps) {
    const isReadOnly = sharedConstraints?.accessType?.toLowerCase() === 'view-only';
    const [remainingText, setRemainingText] = useState<string>('--:--');
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    useEffect(() => {
        if (!sessionExpiry) {
            setRemainingText('--:--');
            return;
        }
        const updateCountdown = () => {
            const diff = Math.max(0, sessionExpiry - Date.now());
            const totalSecs = Math.floor(diff / 1000);
            const hrs = Math.floor(totalSecs / 3600);
            const mins = Math.floor((totalSecs % 3600) / 60);
            const secs = totalSecs % 60;
            const pad = (n: number) => String(n).padStart(2, '0');
            setRemainingText(hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`);
        };
        updateCountdown();
        const timer = setInterval(updateCountdown, 1000);
        return () => clearInterval(timer);
    }, [sessionExpiry]);

    const getTabTitle = () => {
        switch (activeTab) {
            case 'dashboard': return 'Command Center';
            case 'projects': return 'Portfolio Matrix';
            case 'blog': return 'Journal Transmissions';
            case 'skills': return 'Skills Matrix';
            case 'experience': return 'Chronicle Trace';
            case 'profile': return 'Identity Core';
            case 'vault': return 'Storage Matrix';
            case 'settings': return 'System Architecture';
            default: return 'Control Center';
        }
    };

    const selectTab = (tab: string) => {
        setActiveTab(tab);
        setMobileMenuOpen(false);
    };

    return (
        <div className={styles.dashboard}>
            {mobileMenuOpen && (
                <div className={styles.mobileOverlay} onClick={() => setMobileMenuOpen(false)} />
            )}
            <aside className={`${styles.sidebar} ${mobileMenuOpen ? styles.sidebarOpen : ''}`}>
                <div style={{ marginBottom: '3.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '15px', marginBottom: '1.5rem' }}>
                        <img src="/logo.png" alt="Logo" style={{ width: '40px', height: '40px', objectFit: 'contain' }} />
                        <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
                                <div className={styles.pulse} style={{ width: '8px', height: '8px', background: 'var(--admin-accent)', borderRadius: '50%', boxShadow: '0 0 10px var(--admin-accent)' }} />
                                <h1 className={styles.title} style={{ fontSize: '1.25rem' }}>TheCodePrism</h1>
                            </div>
                            <div className={styles.subtitle} style={{ letterSpacing: '2px', textTransform: 'uppercase', fontSize: '0.6rem', opacity: 0.7 }}>Admin Control</div>
                        </div>
                    </div>
                </div>

                <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', flex: 1 }}>
                    <NavItem
                        icon={<LayoutDashboard size={18} />}
                        label="Dashboard"
                        active={activeTab === 'dashboard'}
                        onClick={() => selectTab('dashboard')}
                    />
                    <NavItem
                        icon={<FileText size={18} />}
                        label="Constructs"
                        active={activeTab === 'projects'}
                        onClick={() => selectTab('projects')}
                    />
                    <NavItem
                        icon={<Send size={18} />}
                        label="Broadcasts"
                        active={activeTab === 'blog'}
                        onClick={() => selectTab('blog')}
                    />
                    <NavItem
                        icon={<Brain size={18} />}
                        label="Skills"
                        active={activeTab === 'skills'}
                        onClick={() => selectTab('skills')}
                    />
                    <NavItem
                        icon={<History size={18} />}
                        label="Chronicle"
                        active={activeTab === 'experience'}
                        onClick={() => selectTab('experience')}
                    />
                    <div style={{ height: '1px', background: 'var(--admin-border)', margin: '1rem 0' }} />
                    <NavItem
                        icon={<User size={18} />}
                        label="Identity"
                        active={activeTab === 'profile'}
                        onClick={() => selectTab('profile')}
                    />
                    <NavItem
                        icon={<HardDrive size={18} />}
                        label="The Vault"
                        active={activeTab === 'vault'}
                        onClick={() => selectTab('vault')}
                    />
                    <NavItem
                        icon={<Settings size={18} />}
                        label="Substrate"
                        active={activeTab === 'settings'}
                        onClick={() => selectTab('settings')}
                    />
                </nav>

                <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <a
                        href="/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.blueBtn}
                        style={{ textDecoration: 'none' }}
                    >
                        <Globe size={16} />
                        View Site
                    </a>
                    <button onClick={handleLogout} className={styles.logoutBtn}>
                        <LogOut size={16} />
                        Terminal Exit
                    </button>
                </div>
            </aside>

            <main className={styles.mainContent}>
                <div className={styles.contentArea}>
                    <header className={styles.header}>
                        <div className={styles.tabTitle} style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <button
                                type="button"
                                className={styles.mobileMenuBtn}
                                onClick={() => setMobileMenuOpen(prev => !prev)}
                                aria-label="Toggle navigation menu"
                            >
                                {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
                            </button>
                            <div>
                                <span style={{ color: 'var(--admin-accent)', marginRight: '10px', opacity: 0.5 }}>//</span>
                                {getTabTitle()}
                            </div>
                        </div>

                        <div className={styles.statusBar}>
                            <div className={styles.statusItem}>
                                <ShieldCheck size={14} style={{ color: isReadOnly ? '#f59e0b' : 'var(--admin-accent)' }} />
                                <span className={styles.statusValue} style={{ letterSpacing: '1px' }}>
                                    {sharedConstraints?.userType.toUpperCase() || 'ROOT'}
                                    {isReadOnly ? ' (VIEW-ONLY)' : ''}
                                </span>
                            </div>
                            <div style={{ width: '1px', height: '16px', background: 'var(--admin-border)' }} />
                            <div className={styles.statusItem}>
                                <Cpu size={14} />
                                <span style={{ opacity: 0.5, fontSize: '0.7rem' }}>LINK:</span>
                                <span className={styles.statusValue} style={{ color: '#00ff00', textShadow: '0 0 10px rgba(0, 255, 0, 0.3)' }}>ACTIVE</span>
                            </div>
                            <div style={{ width: '1px', height: '16px', background: 'var(--admin-border)' }} />
                            <div className={styles.statusItem} style={{ gap: '8px' }}>
                                <Clock size={14} style={{ opacity: 0.6 }} />
                                <span className={styles.statusValue} style={{
                                    fontFamily: 'monospace',
                                    fontSize: '0.9rem',
                                    display: 'flex',
                                    alignItems: 'baseline',
                                    gap: '6px'
                                }}>
                                    <span>{remainingText}</span>
                                    <span style={{ fontSize: '0.65rem', opacity: 0.6, textTransform: 'uppercase' }}>LEFT</span>
                                </span>
                            </div>
                        </div>
                    </header>

                    {isReadOnly && (
                        <div style={{
                            marginBottom: '1.5rem',
                            padding: '0.75rem 1.25rem',
                            borderRadius: '10px',
                            background: 'rgba(245, 158, 11, 0.1)',
                            border: '1px solid rgba(245, 158, 11, 0.35)',
                            color: '#fbbf24',
                            fontSize: '0.85rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px'
                        }}>
                            <ShieldCheck size={16} />
                            <span>Read-only shared session active. Creating, editing, uploading, and deleting are disabled.</span>
                        </div>
                    )}

                    <div key={activeTab} className={styles.tabContent}>
                        {activeTab === 'dashboard' && <AnalyticsDashboard />}
                        {activeTab === 'vault' ? (
                            <VaultEditor readOnly={isReadOnly} />
                        ) : (
                            <fieldset
                                disabled={isReadOnly}
                                onSubmitCapture={(e) => { if (isReadOnly) e.preventDefault(); }}
                                style={{ border: 'none', padding: 0, margin: 0, minWidth: 0, opacity: isReadOnly && activeTab !== 'dashboard' ? 0.85 : 1 }}
                            >
                                {activeTab === 'projects' && <ProjectEditor />}
                                {activeTab === 'blog' && <BlogEditor />}
                                {activeTab === 'skills' && <SkillsEditor />}
                                {activeTab === 'experience' && <ExperienceEditor />}
                                {activeTab === 'profile' && <ProfileEditor />}
                                {activeTab === 'settings' && <SettingsEditor />}
                            </fieldset>
                        )}
                    </div>
                </div>
            </main>
        </div>
    );
}

function NavItem({ icon, label, active = false, onClick }: { icon: React.ReactNode, label: string, active?: boolean, onClick?: () => void }) {
    return (
        <div
            onClick={onClick}
            className={`${styles.navItem} ${active ? styles.navItemActive : ''}`}
        >
            {icon}
            <span>{label}</span>
        </div>
    );
}
