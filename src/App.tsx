import React, { useState, useEffect, Component, ErrorInfo, ReactNode } from 'react';
import { AppProvider, useApp, TabId } from './context/AppContext';
import { Sidebar } from './components/Sidebar';
import { AppHeader } from './components/AppHeader';
import { HomeTab } from './components/HomeTab';
import { LibraryTab } from './components/LibraryTab';
import { ChildrenDirectoryTab } from './components/ChildrenDirectoryTab';
import { ChildrenAttendanceTab } from './components/ChildrenAttendanceTab';
import { ServantsDirectoryTab } from './components/ServantsDirectoryTab';
import { ServantsAttendanceTab } from './components/ServantsAttendanceTab';
import { SupervisorsDirectoryTab } from './components/SupervisorsDirectoryTab';
import { SupervisorsAttendanceTab } from './components/SupervisorsAttendanceTab';
import { PersonModal } from './components/PersonModal';
import { BookModal } from './components/BookModal';
import { BirthdayWidget } from './components/BirthdayWidget';
import { LoginModal } from './components/LoginModal';
import { LoginPage } from './components/LoginPage';
import { ForcePasswordChangeModal } from './components/ForcePasswordChangeModal';
import { UserManagementModal } from './components/UserManagementModal';
import { ServicesManagerModal } from './components/ServicesManagerModal';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { PersonalProfileModal } from './components/PersonalProfileModal';
import { Child, Servant, Supervisor, Book } from './types';
import { AlertTriangle, X, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI Error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#FAF7F2] dark:bg-[#12050b] flex items-center justify-center p-6 font-['Cairo',sans-serif]"
        >
          <div className="max-w-md w-full bg-white dark:bg-[#1a0a12] border-2 border-[#D4AF37]/60 rounded-3xl p-8 text-center shadow-xl space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 flex items-center justify-center">
              <AlertTriangle className="w-8 h-8" />
            </div>
            <h1 className="text-xl font-black text-[#7A1523] dark:text-[#D4AF37]">
              حدث خطأ غير متوقع في الواجهة
            </h1>
            <p className="text-xs text-slate-600 dark:text-stone-300 leading-relaxed">
              نعتذر عن هذا العطل المؤقت. بياناتك محفوظة بأمان على السحابة. يرجى إعادة تحميل الصفحة للمتابعة.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#7A1523] hover:bg-[#5e101b] text-white font-bold text-xs shadow-md transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>إعادة تحميل الصفحة</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  const { 
    currentUser, role, activeTab, setActiveTab, addChild, updateChild, addServant, updateServant, 
    addSupervisor, updateSupervisor, addBook, updateBook, syncError, dismissSyncError
  } = useApp();

  // Mobile sidebar drawer state
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);

  // Person Modal State
  const [personModalOpen, setPersonModalOpen] = useState(false);
  const [personModalType, setPersonModalType] = useState<'child' | 'servant' | 'supervisor'>('child');
  const [editingPerson, setEditingPerson] = useState<any>(null);

  // Book Modal State
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [bookToView, setBookToView] = useState<Book | null>(null);

  // Birthday Widget State
  const [birthdayOpen, setBirthdayOpen] = useState(false);

  // Auth, Profile & Harbor Management State
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [userManagementOpen, setUserManagementOpen] = useState(false);
  const [servicesManagerOpen, setServicesManagerOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  // RBAC Guard: Protect routes and tabs based on role
  useEffect(() => {
    if (!currentUser) return;

    if (role === 'khadem' || role === 'general_dock') {
      const allowedKhademTabs: TabId[] = [
        'home', 'library', 'children_attendance', 'children_directory'
      ];
      if (!allowedKhademTabs.includes(activeTab)) {
        setActiveTab('children_attendance');
      }
    } else if (role === 'amin_fasl' || role === 'mosaed_amin') {
      const allowedAminFaslTabs: TabId[] = [
        'home', 'library', 'children_attendance', 'children_directory',
        'servants_directory', 'servants_attendance'
      ];
      if (!allowedAminFaslTabs.includes(activeTab)) {
        setActiveTab('children_attendance');
      }
    } else if (role === 'amin_khedma_am') {
      const allowedAminAmTabs: TabId[] = [
        'home', 'library', 'children_attendance', 'children_directory',
        'servants_directory', 'servants_attendance', 'supervisors_directory', 'supervisors_attendance'
      ];
      if (!allowedAminAmTabs.includes(activeTab)) {
        setActiveTab('supervisors_directory');
      }
    }
  }, [role, activeTab, currentUser, setActiveTab]);

  // If user is not logged in, render the dedicated Login Page
  if (!currentUser) {
    return <LoginPage />;
  }

  // If user has temporary password / isFirstLogin: true, block access until updated
  if (currentUser.isTempPassword) {
    return <ForcePasswordChangeModal />;
  }

  // Modal Triggers for Children
  const handleOpenAddChild = () => {
    setEditingPerson(null);
    setPersonModalType('child');
    setPersonModalOpen(true);
  };

  const handleOpenEditChild = (child: Child) => {
    setEditingPerson(child);
    setPersonModalType('child');
    setPersonModalOpen(true);
  };

  const handleOpenViewChild = (child: Child) => {
    setEditingPerson(child);
    setPersonModalType('child');
    setPersonModalOpen(true);
  };

  // Modal Triggers for Servants
  const handleOpenAddServant = () => {
    setEditingPerson(null);
    setPersonModalType('servant');
    setPersonModalOpen(true);
  };

  const handleOpenEditServant = (servant: Servant) => {
    setEditingPerson(servant);
    setPersonModalType('servant');
    setPersonModalOpen(true);
  };

  // Modal Triggers for Supervisors
  const handleOpenAddSupervisor = () => {
    setEditingPerson(null);
    setPersonModalType('supervisor');
    setPersonModalOpen(true);
  };

  const handleOpenEditSupervisor = (sup: Supervisor) => {
    setEditingPerson(sup);
    setPersonModalType('supervisor');
    setPersonModalOpen(true);
  };

  // Modal Triggers for Books
  const handleOpenAddBook = () => {
    setBookToView(null);
    setBookModalOpen(true);
  };

  const handleOpenViewBook = (book: Book) => {
    setBookToView(book);
    setBookModalOpen(true);
  };

  // Person Save Handler
  const handleSavePerson = async (data: any) => {
    if (personModalType === 'child') {
      if (editingPerson) await updateChild(editingPerson.id, data);
      else await addChild(data);
    } else if (personModalType === 'servant') {
      if (editingPerson) await updateServant(editingPerson.id, data);
      else await addServant(data);
    } else {
      if (editingPerson) await updateSupervisor(editingPerson.id, data);
      else await addSupervisor(data);
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#f7f5f0] dark:bg-[#12050b] text-slate-900 dark:text-stone-100 flex flex-row font-['Cairo',sans-serif] selection:bg-burgundy-700 selection:text-churchgold-200 transition-colors duration-200" dir="rtl">
      
      {/* Sidebar Navigation on the Side */}
      {/* Sidebar Navigation on the Side */}
      <Sidebar 
        isOpenMobile={sidebarMobileOpen}
        onCloseMobile={() => setSidebarMobileOpen(false)}
        onOpenBirthdays={() => setBirthdayOpen(true)}
        onOpenProfile={() => setProfileModalOpen(true)}
        onOpenUserManagement={() => setUserManagementOpen(true)}
        onOpenServicesManager={() => setServicesManagerOpen(true)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen overflow-x-hidden">
        
        {/* PWA App Install Banner */}
        <PWAInstallBanner />

        {/* Top Header */}
        <AppHeader 
          onToggleSidebar={() => setSidebarMobileOpen(prev => !prev)}
          onOpenBirthdays={() => setBirthdayOpen(true)}
          onOpenLogin={() => setLoginModalOpen(true)}
          onOpenProfile={() => setProfileModalOpen(true)}
          onOpenUserManagement={() => setUserManagementOpen(true)}
          onOpenServicesManager={() => setServicesManagerOpen(true)}
        />

        {syncError && (
          <div
            role="alert"
            className="no-print max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-3"
          >
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-100 text-xs font-bold shadow-xs">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="break-words">{syncError}</span>
              </div>
              <button
                type="button"
                onClick={dismissSyncError}
                aria-label="إغلاق التنبيه"
                className="p-1 rounded-lg hover:bg-amber-200/70 dark:hover:bg-amber-900/60 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Main View Container */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 main-content-area">
          {activeTab === 'home' && (
            <HomeTab
              onOpenAddChild={handleOpenAddChild}
              onOpenBirthdays={() => setBirthdayOpen(true)}
              onOpenUserManagement={() => setUserManagementOpen(true)}
              onOpenProfile={() => setProfileModalOpen(true)}
            />
          )}

          {activeTab === 'library' && (
            <LibraryTab
              onOpenAddBook={handleOpenAddBook}
              onViewBook={handleOpenViewBook}
            />
          )}

          {activeTab === 'children_directory' && (
            <ChildrenDirectoryTab
              onAddChild={handleOpenAddChild}
              onEditChild={handleOpenEditChild}
              onViewChild={handleOpenViewChild}
            />
          )}

          {activeTab === 'children_attendance' && (
            <ChildrenAttendanceTab />
          )}

          {activeTab === 'servants_directory' && (
            <ServantsDirectoryTab
              onAddServant={handleOpenAddServant}
              onEditServant={handleOpenEditServant}
            />
          )}

          {activeTab === 'servants_attendance' && (
            <ServantsAttendanceTab />
          )}

          {activeTab === 'supervisors_directory' && (
            <SupervisorsDirectoryTab
              onAddSupervisor={handleOpenAddSupervisor}
              onEditSupervisor={handleOpenEditSupervisor}
            />
          )}

          {activeTab === 'supervisors_attendance' && (
            <SupervisorsAttendanceTab />
          )}
        </main>

        {/* Footer */}
        <footer className="bg-white dark:bg-[#190912] border-t border-amber-200/60 dark:border-[#381321] mt-12 py-5 text-xs text-slate-500 dark:text-stone-400 no-print transition-colors duration-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 font-semibold text-slate-700 dark:text-stone-200">
              <img 
                src="/church_logo.jpg" 
                alt="شعار كنيسة ماريوحنا المعمدان" 
                className="w-5 h-5 rounded-full object-cover ring-1 ring-churchgold-400"
                referrerPolicy="no-referrer" 
              />
              <span>كنيسة ماريوحنا المعمدان بالمعراج - مطرانية المعادي للأقباط الأرثوذكس</span>
            </div>
          </div>
        </footer>

      </div>

      {/* Modals */}
      <PersonModal
        isOpen={personModalOpen}
        onClose={() => setPersonModalOpen(false)}
        type={personModalType}
        initialData={editingPerson}
        onSave={handleSavePerson}
      />

      <BookModal
        isOpen={bookModalOpen}
        onClose={() => setBookModalOpen(false)}
        bookToView={bookToView}
        onAddBook={(bookData) => addBook(bookData)}
        onUpdateBook={updateBook}
      />

      <BirthdayWidget
        isOpen={birthdayOpen}
        onClose={() => setBirthdayOpen(false)}
      />

      <LoginModal
        isOpen={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
      />

      <UserManagementModal
        isOpen={userManagementOpen}
        onClose={() => setUserManagementOpen(false)}
      />

      <ServicesManagerModal
        isOpen={servicesManagerOpen}
        onClose={() => setServicesManagerOpen(false)}
      />

      <PersonalProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
      />

    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppContent />
      </AppProvider>
    </ErrorBoundary>
  );
}
