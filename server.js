import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, query, onSnapshot, addDoc, updateDoc, deleteDoc, doc, Timestamp, setLogLevel } from 'firebase/firestore';

// Componente de Ícone (Para Intimação Pendente)
const BellAlertIcon = (props) => (
  <svg {...props} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
    <path fillRule="evenodd" d="M5.25 9a6 6 0 0 1 12 0v6l2.25 2.25a.75.75 0 0 1-1.06 1.06L18 18.06V19.5a.75.75 0 0 1-.75.75h-2.25a.75.75 0 0 1 0-1.5H18v-1.44l-2.03-2.03a.75.75 0 0 1-.22-.53v-6a4.5 4.5 0 1 0-9 0v6a.75.75 0 0 1-.22.53L6 18.06V19.5a.75.75 0 0 1-.75.75H3a.75.75 0 0 1-.75-.75V18.75a.75.75 0 0 1 1.5 0v.75h1.5v-1.44l-1.97-1.97A.75.75 0 0 1 3 15v-6ZM12 4.5a.75.75 0 0 1 .75.75V7.5a.75.75 0 0 1-1.5 0V5.25A.75.75 0 0 1 12 4.5ZM10 20.25a2 2 0 1 0 4 0h-4Z" clipRule="evenodd" />
  </svg>
);

// Componente de Ícone para Deletar
const TrashIcon = (props) => (
  <svg {...props} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
    <path fillRule="evenodd" d="M16.5 4.475a.75.75 0 0 0-.75-.75h-4.5a.75.75 0 0 0-.75.75v1.25c0 .066-.026.13-.073.177l-1.85 1.85a.75.75 0 0 0-.177.53v.25c0 .066.026.13.073.177l.85.85a.75.75 0 0 0 .53.177h.25v.75a.75.75 0 0 0 1.5 0v-.75h4v.75a.75.75 0 0 0 1.5 0v-.75h.25a.75.75 0 0 0 .53-.177l.85-.85c.047-.047.073-.111.073-.177v-.25a.75.75 0 0 0-.177-.53l-1.85-1.85a.75.75 0 0 0-.073-.177V4.475ZM12 6.5a.75.75 0 0 1 .75.75V18a.75.75 0 0 1-1.5 0V7.25a.75.75 0 0 1 .75-.75Z" clipRule="evenodd" />
  </svg>
);

// Componente de Ícone para Busca
const SearchIcon = (props) => (
  <svg {...props} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor">
    <path fillRule="evenodd" d="M10.5 3.75a6.75 6.75 0 1 0 0 13.5 6.75 6.75 0 0 0 0-13.5ZM2.25 10.5a8.25 8.25 0 1 1 14.59 5.28l4.69 4.69a.75.75 0 1 1-1.06 1.06l-4.69-4.69A8.25 8.25 0 0 1 2.25 10.5Z" clipRule="evenodd" />
  </svg>
);

// Componente de Ícone para Prazo
const ClockIcon = (props) => (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 9a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
    </svg>
);

// Função para formatar a data (dd/MMM/yyyy)
const formatDate = (date) => {
  if (!date) return 'N/A';
  return date.toLocaleDateString('pt-BR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

// Função para verificar o status do prazo
const getDeadlineStatus = (date) => {
    if (!date) return { status: 'Sem Prazo', color: 'text-gray-500' };

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const deadlineDate = new Date(date);
    deadlineDate.setHours(0, 0, 0, 0);

    const diffTime = deadlineDate.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
        return { status: 'Prazo Vencido', color: 'text-red-700 font-bold bg-red-200/50 p-1 rounded-md' };
    } else if (diffDays <= 7) {
        return { status: `Vence em ${diffDays} dias`, color: 'text-orange-600 font-bold bg-orange-200/50 p-1 rounded-md' };
    } else {
        return { status: `Faltam ${diffDays} dias`, color: 'text-green-600 font-semibold' };
    }
};

// Componente Principal do Aplicativo
const App = () => {
  // Variáveis globais de ambiente fornecidas pelo Canvas
  const appId = typeof __app_id !== 'undefined' ? __app_id : 'advocacia-app-default';
  const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
  const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

  // Estados do Aplicativo
  const [processes, setProcesses] = useState([]);
  const [newProcess, setNewProcess] = useState({
    numero: '',
    cliente: '',
    comarca: '',
    movimentacao: '',
    proximoPrazo: '', 
  });
  const [isLoading, setIsLoading] = useState(true);
  const [db, setDb] = useState(null);
  const [userId, setUserId] = useState(null);
  const [error, setError] = useState(null);
  const [numeroError, setNumeroError] = useState(''); // NOVO: Estado para erro de validação do número
  
  // ESTADOS PARA BUSCA E FILTRO
  const [searchTerm, setSearchTerm] = useState('');
  const [filterAlerts, setFilterAlerts] = useState(false);
  
  // ESTADO: Para gerenciar a edição in-line
  const [editing, setEditing] = useState({
    id: null,    
    field: null, 
    value: ''    
  });
  
  // NOVO: Função de validação de 12 dígitos (TJSE)
  const validateNumero = (numero) => {
    const cleanNumero = numero.replace(/\D/g, ''); // Remove todos os não-dígitos
    if (cleanNumero.length === 12 && /^\d+$/.test(cleanNumero)) {
      setNumeroError('');
      return cleanNumero;
    } else {
      setNumeroError('O número do processo deve ter exatamente 12 dígitos (padrão TJSE).');
      return null;
    }
  };
  
  // Handler para input do Número do Processo (limita a 12 caracteres e apenas números)
  const handleNumeroChange = (e) => {
    const value = e.target.value.replace(/\D/g, '').slice(0, 12); // Permite apenas números e limita a 12
    setNewProcess({ ...newProcess, numero: value });
    if (value.length === 12) {
      validateNumero(value);
    } else if (value.length > 0) {
      setNumeroError('O número deve ter 12 dígitos.');
    } else {
      setNumeroError('');
    }
  };


  // 1. Inicialização do Firebase e Autenticação
  useEffect(() => {
    try {
      if (Object.keys(firebaseConfig).length === 0) {
        throw new Error("Configuração do Firebase não encontrada. Verifique as variáveis de ambiente.");
      }
      
      setLogLevel('debug');
      
      const app = initializeApp(firebaseConfig);
      const firestoreDb = getFirestore(app);
      const auth = getAuth(app);
      
      setDb(firestoreDb);

      const unsubscribe = onAuthStateChanged(auth, async (user) => {
        if (user) {
          setUserId(user.uid);
          setError(null);
        } else {
          try {
            if (initialAuthToken) {
              await signInWithCustomToken(auth, initialAuthToken);
            } else {
              await signInAnonymously(auth);
            }
          } catch (authError) {
            console.error("Erro na autenticação:", authError);
            setError("Falha na autenticação. Não é possível acessar o banco de dados.");
          }
        }
        setIsLoading(false);
      });

      return () => unsubscribe();

    } catch (e) {
      console.error("Erro ao inicializar o Firebase:", e);
      setError("Erro grave na inicialização. Verifique o console.");
      setIsLoading(false);
    }
  }, []);

  // 2. Listener de Dados em Tempo Real (Firestore)
  useEffect(() => {
    if (!db || !userId) return;

    const collectionPath = `artifacts/${appId}/users/${userId}/processos`;
    const q = query(collection(db, collectionPath));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const processesData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        // Converte o Timestamp do Firestore para Date
        dataMovimentacao: doc.data().dataMovimentacao?.toDate() || null,
        criadoEm: doc.data().criadoEm?.toDate() || null,
        proximoPrazo: doc.data().proximoPrazo?.toDate() || null, 
      }));

      // Ordena pelos mais recentes
      processesData.sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));

      setProcesses(processesData);
      setIsLoading(false);
    }, (err) => {
      console.error("Erro ao escutar dados do Firestore:", err);
      setError("Erro ao carregar os processos. Tente recarregar.");
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [db, userId, appId]);

  // Função para adicionar um novo processo
  const handleAddProcess = useCallback(async (e) => {
    e.preventDefault();
    
    // NOVO: Validação do Número do Processo no momento da submissão
    const validatedNumero = validateNumero(newProcess.numero);
    if (!db || !userId || !validatedNumero || !newProcess.cliente) {
      if (!validatedNumero) {
          setError("O número do processo deve ter exatamente 12 dígitos. Corrija o campo.");
      } else {
          setError("Preencha o Número do Processo e o Nome do Cliente.");
      }
      return;
    }
    
    setError(null);

    const processData = {
      ...newProcess,
      numero: validatedNumero, // Usa o número validado (limpo)
      hasAlert: false, 
      criadoEm: Timestamp.now(), 
      dataMovimentacao: newProcess.movimentacao ? Timestamp.now() : null,
      proximoPrazo: newProcess.proximoPrazo 
        ? Timestamp.fromDate(new Date(newProcess.proximoPrazo + 'T12:00:00')) 
        : null,
    };

    try {
      const collectionPath = `artifacts/${appId}/users/${userId}/processos`;
      await addDoc(collection(db, collectionPath), processData);
      
      // Limpar o formulário após o sucesso
      setNewProcess({
        numero: '',
        cliente: '',
        comarca: '',
        movimentacao: '',
        proximoPrazo: '', 
      });
      setNumeroError(''); // Limpa o erro de validação
    } catch (err) {
      console.error("Erro ao adicionar processo:", err);
      setError("Falha ao salvar o processo. Verifique sua conexão.");
    }
  }, [db, userId, appId, newProcess]);

  // Função para alternar o status de Intimação/Aviso
  const handleToggleAlert = useCallback(async (id, currentStatus) => {
    if (!db || !userId) return;

    try {
      const docPath = `artifacts/${appId}/users/${userId}/processos/${id}`;
      await updateDoc(doc(db, docPath), {
        hasAlert: !currentStatus,
      });
    } catch (err) {
      console.error("Erro ao alternar aviso:", err);
      setError("Falha ao atualizar o aviso.");
    }
  }, [db, userId, appId]);

  // Função para deletar um processo
  const handleDeleteProcess = useCallback(async (id) => {
    if (!db || !userId) return;

    if (!window.confirm("Tem certeza que deseja DELETAR este processo? Esta ação é irreversível.")) {
        return;
    }

    try {
      const docPath = `artifacts/${appId}/users/${userId}/processos/${id}`;
      await deleteDoc(doc(db, docPath));
    } catch (err) {
      console.error("Erro ao deletar processo:", err);
      setError("Falha ao deletar o processo.");
    }
  }, [db, userId, appId]);

  // FUNÇÕES DE EDIÇÃO IN-LINE
  
  // 1. Inicia o modo de edição para um campo específico
  const handleStartEdit = (id, field, initialValue) => {
    if (!userId) {
        setError("Autenticação necessária para editar.");
        return;
    }
    
    let valueToEdit = initialValue;
    
    if (field === 'proximoPrazo' && initialValue instanceof Date) {
        const year = initialValue.getFullYear();
        const month = String(initialValue.getMonth() + 1).padStart(2, '0');
        const day = String(initialValue.getDate()).padStart(2, '0');
        valueToEdit = `${year}-${month}-${day}`;
    }

    setEditing({ id, field, value: valueToEdit });
  };

  // 2. Atualiza o valor enquanto o usuário digita
  const handleChangeEdit = (e) => {
    // NOVO: Aplica a mesma regra de 12 dígitos para edição in-line do número
    if (editing.field === 'numero') {
      const value = e.target.value.replace(/\D/g, '').slice(0, 12);
      setEditing(prev => ({ ...prev, value: value }));
    } else {
      setEditing(prev => ({ ...prev, value: e.target.value }));
    }
  };
  
  // 3. Salva a edição no Firestore e reseta o estado de edição
  const handleSaveEdit = useCallback(async (id, field, currentValue) => {
    if (!db || !userId || !id || !field) return;

    let valueToSave = currentValue;

    // NOVO: Validação e tratamento do campo Número do Processo (12 dígitos)
    if (field === 'numero') {
        valueToSave = validateNumero(currentValue);
        if (!valueToSave) {
            // Se a validação falhar, define o erro e não salva
            setError("Edição do Número Falhou: Deve ter 12 dígitos. Corrija para salvar.");
            setEditing({ id: null, field: null, value: '' }); // Sai do modo de edição
            return;
        }
    }
    
    setError(null); // Limpa erros de validação anteriores se o salvamento prosseguir

    try {
      const docPath = `artifacts/${appId}/users/${userId}/processos/${id}`;
      
      const updateData = { [field]: valueToSave };

      if (field === 'movimentacao' && valueToSave) {
          updateData.dataMovimentacao = Timestamp.now();
      }
      
      if (field === 'proximoPrazo') {
          if (valueToSave) {
              updateData.proximoPrazo = Timestamp.fromDate(new Date(valueToSave + 'T12:00:00'));
          } else {
              updateData.proximoPrazo = null;
          }
      }

      await updateDoc(doc(db, docPath), updateData);
      
      setEditing({ id: null, field: null, value: '' });

    } catch (err) {
      console.error("Erro ao salvar edição in-line:", err);
      setError("Falha ao salvar a edição. Tente novamente.");
      setEditing({ id: null, field: null, value: '' });
    }
  }, [db, userId, appId, validateNumero]);


  // 4. Lida com a tecla Enter para salvar (além do onBlur)
  const handleKeyDown = (e, id, field, value) => {
    if (e.key === 'Enter') {
      e.preventDefault(); 
      handleSaveEdit(id, field, value);
      e.target.blur(); 
    } else if (e.key === 'Escape') {
      setEditing({ id: null, field: null, value: '' }); 
      e.target.blur();
    }
  };
  // FIM DAS FUNÇÕES DE EDIÇÃO IN-LINE

  // FUNÇÃO DE FILTRAGEM E BUSCA
  const filteredProcesses = useMemo(() => {
    let list = processes;

    // 1. Filtro por Intimação Pendente
    if (filterAlerts) {
      list = list.filter(p => p.hasAlert);
    }

    // 2. Filtro por Busca (Search Term)
    if (searchTerm.trim() !== '') {
      const searchLower = searchTerm.toLowerCase();
      list = list.filter(p => 
        p.numero.toLowerCase().includes(searchLower) ||
        p.cliente.toLowerCase().includes(searchLower) ||
        p.comarca.toLowerCase().includes(searchLower) ||
        p.movimentacao.toLowerCase().includes(searchLower)
      );
    }
    
    // 3. Ordena para colocar os prazos vencidos/próximos no topo
    list.sort((a, b) => {
      
      // Lógica de desempate para prazos: os mais próximos vêm primeiro
      if (a.proximoPrazo && b.proximoPrazo) {
          return a.proximoPrazo.getTime() - b.proximoPrazo.getTime();
      }
      
      // Coloca os que tem prazo na frente dos que não tem
      if (a.proximoPrazo && !b.proximoPrazo) return -1;
      if (!a.proximoPrazo && b.proximoPrazo) return 1;

      // Se não houver prazo, mantém a ordem original de criação.
      return (b.criadoEm || 0) - (a.criadoEm || 0); 
    });


    return list;
  }, [processes, filterAlerts, searchTerm]);


  // Mensagem de status no topo
  const StatusMessage = useMemo(() => {
    if (error) {
        return <p className="text-sm font-semibold text-red-600 bg-red-100 p-3 rounded-lg border border-red-300">⚠️ {error}</p>;
    }
    if (isLoading) {
        return <p className="text-sm font-semibold text-indigo-600 bg-indigo-100 p-3 rounded-lg">Carregando dados...</p>;
    }
    if (!userId) {
        return <p className="text-sm font-semibold text-yellow-600 bg-yellow-100 p-3 rounded-lg border border-yellow-300">Autenticando usuário...</p>;
    }
    return <p className="text-sm text-green-700">Seu ID de Usuário: <span className="font-mono text-xs">{userId}</span></p>;
  }, [isLoading, userId, error]);

  // Renderização principal do componente
  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-6 font-sans">
      <div className="max-w-4xl mx-auto">
        <header className="mb-8">
          <h1 className="text-3xl font-extrabold text-gray-900 tracking-tight">
            Gestão de Processos Jurídicos (TJSE 12 Dígitos)
          </h1>
          <p className="text-gray-600">
            Busque, filtre e gerencie seus processos de forma eficiente.
          </p>
          <div className="mt-4">{StatusMessage}</div>
        </header>

        {/* Formulário de Cadastro */}
        <div className="bg-white p-6 shadow-xl rounded-xl mb-10 border border-gray-100">
          <h2 className="text-xl font-bold text-gray-800 mb-4">Adicionar Novo Processo</h2>
          <form onSubmit={handleAddProcess} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-1">
                <input
                type="text"
                placeholder="Nº do Processo (Ex: 202564003356 - Apenas 12 Dígitos)"
                className={`p-3 border rounded-lg focus:ring-indigo-500 focus:border-indigo-500 transition duration-150 w-full ${
                  numeroError ? 'border-red-500' : 'border-gray-300'
                }`}
                value={newProcess.numero}
                onChange={handleNumeroChange}
                required
                maxLength={12} // Limita o input visualmente
                disabled={!userId}
                />
                {numeroError && <p className="text-xs text-red-500 mt-1 font-medium">{numeroError}</p>}
            </div>
            
            <input
              type="text"
              placeholder="Cliente/Parte"
              className="p-3 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 transition duration-150"
              value={newProcess.cliente}
              onChange={(e) => setNewProcess({ ...newProcess, cliente: e.target.value })}
              required
              disabled={!userId}
            />
            <input
              type="text"
              placeholder="Vara/Comarca"
              className="p-3 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 transition duration-150"
              value={newProcess.comarca}
              onChange={(e) => setNewProcess({ ...newProcess, comarca: e.target.value })}
              disabled={!userId}
            />
            <input
              type="text"
              placeholder="Última Movimentação/Ato Processual"
              className="p-3 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 transition duration-150"
              value={newProcess.movimentacao}
              onChange={(e) => setNewProcess({ ...newProcess, movimentacao: e.target.value })}
              disabled={!userId}
            />
            
            <input
              type="date"
              placeholder="Próximo Prazo (Data)"
              className="p-3 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 transition duration-150"
              value={newProcess.proximoPrazo}
              onChange={(e) => setNewProcess({ ...newProcess, proximoPrazo: e.target.value })}
              disabled={!userId}
            />
            <div className="md:col-span-1">
              <button
                type="submit"
                className={`w-full p-3 font-semibold text-white rounded-lg transition duration-200 shadow-md ${
                  userId && !numeroError
                    ? 'bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-4 focus:ring-indigo-500 focus:ring-opacity-50'
                    : 'bg-gray-400 cursor-not-allowed'
                }`}
                disabled={!userId || !!numeroError}
              >
                {userId ? 'Adicionar Processo' : 'Aguardando Conexão...'}
              </button>
            </div>
          </form>
        </div>
        
        {/* BUSCA E FILTRO */}
        <div className="bg-white p-6 shadow-xl rounded-xl mb-6 border border-gray-100">
            <div className="flex flex-col sm:flex-row gap-4 items-center">
                {/* Campo de Busca */}
                <div className="relative flex-grow w-full sm:w-auto">
                    <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none text-gray-400">
                        <SearchIcon className="w-5 h-5" />
                    </div>
                    <input
                        type="text"
                        placeholder="Buscar por Nº, Cliente, Comarca ou Movimentação..."
                        className="w-full p-3 pl-10 border border-gray-300 rounded-lg focus:ring-indigo-500 focus:border-indigo-500 transition duration-150"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        disabled={!userId}
                    />
                </div>
                
                {/* Checkbox de Filtro */}
                <div className="flex items-center space-x-2 bg-yellow-50 p-3 rounded-lg flex-shrink-0">
                    <input
                        id="filter-alert"
                        type="checkbox"
                        checked={filterAlerts}
                        onChange={(e) => setFilterAlerts(e.target.checked)}
                        className="w-4 h-4 text-red-600 bg-gray-100 border-gray-300 rounded focus:ring-red-500"
                        disabled={!userId}
                    />
                    <label htmlFor="filter-alert" className="text-sm font-medium text-gray-700 select-none">
                        Mostrar apenas Intimações Pendentes
                    </label>
                </div>
            </div>
            {searchTerm && (
                 <p className="mt-3 text-sm text-gray-500">
                    Resultado da busca: <span className="font-semibold text-indigo-600">{filteredProcesses.length}</span> processos encontrados.
                </p>
            )}
        </div>


        {/* Lista de Processos */}
        <section>
          <h2 className="text-2xl font-bold text-gray-800 mb-6">Processos Encontrados ({filteredProcesses.length})</h2>
          
          {filteredProcesses.length === 0 && !isLoading && !error && (
            <div className="text-center p-12 bg-white rounded-xl shadow-inner text-gray-500">
                {searchTerm || filterAlerts ? (
                    <p className="text-lg font-medium">Nenhum processo corresponde aos filtros/busca.</p>
                ) : (
                    <p className="text-lg font-medium">Nenhum processo cadastrado ainda.</p>
                )}
              <p className="text-sm mt-2">Use o formulário acima para começar a gerenciar.</p>
            </div>
          )}

          <div className="space-y-4">
            {filteredProcesses.map((p) => {
              const isEditingNumero = editing.id === p.id && editing.field === 'numero'; // NOVO: Edição do número
              const isEditingClient = editing.id === p.id && editing.field === 'cliente';
              const isEditingComarca = editing.id === p.id && editing.field === 'comarca';
              const isEditingMovimentacao = editing.id === p.id && editing.field === 'movimentacao';
              const isEditingPrazo = editing.id === p.id && editing.field === 'proximoPrazo';
              
              const deadlineStatus = getDeadlineStatus(p.proximoPrazo);


              return (
                <div
                  key={p.id}
                  className={`flex items-start p-4 rounded-xl shadow-lg transition duration-300 ease-in-out border-l-8 ${
                    p.hasAlert ? 'bg-red-50 border-red-500 hover:shadow-xl' : 'bg-white border-indigo-500 hover:shadow-md'
                  }`}
                >
                  <div className="flex-grow min-w-0">
                    {/* Número do Processo (Editável, 12 Dígitos) */}
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-2">
                      <h3 className="text-lg font-bold truncate text-gray-900">
                        {isEditingNumero ? (
                           <input
                            type="text"
                            value={editing.value}
                            onChange={handleChangeEdit}
                            onBlur={() => handleSaveEdit(p.id, 'numero', editing.value)}
                            onKeyDown={(e) => handleKeyDown(e, p.id, 'numero', editing.value)}
                            className="px-2 py-1 border border-indigo-400 rounded-md text-lg font-bold w-[120px]"
                            autoFocus
                            placeholder="12 Dígitos"
                            maxLength={12} // Garante 12
                           />
                        ) : (
                            <span
                                onClick={() => handleStartEdit(p.id, 'numero', p.numero)}
                                className="cursor-pointer hover:text-indigo-800 hover:underline"
                                title="Clique para editar o Número do Processo (12 dígitos)"
                            >
                                {p.numero}
                            </span>
                        )}
                        
                        {/* Cliente/Parte (Editável) */}
                        {isEditingClient ? (
                           <input
                            type="text"
                            value={editing.value}
                            onChange={handleChangeEdit}
                            onBlur={() => handleSaveEdit(p.id, 'cliente', editing.value)}
                            onKeyDown={(e) => handleKeyDown(e, p.id, 'cliente', editing.value)}
                            className="ml-2 px-2 py-1 border border-indigo-400 rounded-md text-base font-medium text-indigo-600 w-auto min-w-[150px]"
                            autoFocus
                            placeholder="Nome do Cliente"
                           />
                        ) : (
                          <span
                            onClick={() => handleStartEdit(p.id, 'cliente', p.cliente)}
                            className="font-medium text-indigo-600 ml-2 cursor-pointer hover:text-indigo-800 hover:underline"
                            title="Clique para editar o Cliente"
                          >
                            ({p.cliente})
                          </span>
                        )}
                      </h3>
                      <p className="text-sm text-gray-500 mt-1 sm:mt-0 sm:ml-4 whitespace-nowrap">
                        Criado em: {formatDate(p.criadoEm)}
                      </p>
                    </div>
                    
                    {/* Comarca (Editável) */}
                    <p className="text-sm text-gray-700 mt-2 flex items-center">
                      <span className="font-semibold text-gray-800 mr-2">Comarca:</span>
                      {isEditingComarca ? (
                        <input
                          type="text"
                          value={editing.value}
                          onChange={handleChangeEdit}
                          onBlur={() => handleSaveEdit(p.id, 'comarca', editing.value)}
                          onKeyDown={(e) => handleKeyDown(e, p.id, 'comarca', editing.value)}
                          className="px-2 py-1 border border-indigo-400 rounded-md text-sm w-full max-w-xs"
                          autoFocus
                          placeholder="Vara/Comarca"
                        />
                      ) : (
                        <span 
                          onClick={() => handleStartEdit(p.id, 'comarca', p.comarca)}
                          className="cursor-pointer hover:text-gray-900 hover:underline"
                          title="Clique para editar a Comarca"
                        >
                          {p.comarca || 'Não informada (Clique para editar)'}
                        </span>
                      )}
                    </p>
                    
                    {/* Próximo Prazo (Editável) */}
                    <div className="flex items-center mt-3 text-sm">
                        <ClockIcon className={`w-4 h-4 mr-2 ${deadlineStatus.color.includes('red') ? 'text-red-600' : deadlineStatus.color.includes('orange') ? 'text-orange-500' : 'text-indigo-600'}`} />
                        <span className="font-semibold text-gray-800 mr-2">Próximo Prazo:</span>
                        {isEditingPrazo ? (
                            <input
                                type="date"
                                value={editing.value}
                                onChange={handleChangeEdit}
                                onBlur={() => handleSaveEdit(p.id, 'proximoPrazo', editing.value)}
                                onKeyDown={(e) => handleKeyDown(e, p.id, 'proximoPrazo', editing.value)}
                                className="px-2 py-1 border border-indigo-400 rounded-md text-sm"
                                autoFocus
                            />
                        ) : (
                            <span 
                                onClick={() => handleStartEdit(p.id, 'proximoPrazo', p.proximoPrazo)}
                                className={`cursor-pointer hover:underline ${deadlineStatus.color}`}
                                title="Clique para editar o Prazo"
                            >
                                {p.proximoPrazo ? formatDate(p.proximoPrazo) : 'Definir Prazo (Clique para editar)'}
                                {p.proximoPrazo && <span className="ml-2 text-xs font-normal text-gray-600">{deadlineStatus.status}</span>}
                            </span>
                        )}
                    </div>

                    {/* Movimentação (Editável como Área de Texto) */}
                    <div className="mt-4 p-3 bg-gray-100 rounded-md text-sm text-gray-800 border-l-4 border-gray-300">
                        <p className="font-semibold mb-1">
                            Última Movimentação ({formatDate(p.dataMovimentacao)}):
                        </p>
                        {isEditingMovimentacao ? (
                            <textarea
                                value={editing.value}
                                onChange={handleChangeEdit}
                                onBlur={() => handleSaveEdit(p.id, 'movimentacao', editing.value)}
                                onKeyDown={(e) => handleKeyDown(e, p.id, 'movimentacao', editing.value)}
                                className="w-full p-2 border border-indigo-400 rounded-md resize-y min-h-[60px]"
                                autoFocus
                                placeholder="Descreva o último ato processual..."
                            />
                        ) : (
                            <p 
                                onClick={() => handleStartEdit(p.id, 'movimentacao', p.movimentacao)}
                                className="italic cursor-pointer hover:text-gray-900 hover:bg-gray-200 p-1 rounded-sm transition duration-100"
                                title="Clique para editar a movimentação (Salva com Enter)"
                            >
                                {p.movimentacao || 'Nenhuma movimentação registrada. (Clique para adicionar)'}
                            </p>
                        )}
                    </div>
                  </div>

                  {/* Botões de Ação */}
                  <div className="flex flex-col items-center ml-4 space-y-2 flex-shrink-0">
                    {/* Botão de Alerta/Intimação */}
                    <button
                      onClick={() => handleToggleAlert(p.id, p.hasAlert)}
                      className={`p-3 rounded-full transition duration-150 transform hover:scale-105 shadow-md ${
                        p.hasAlert ? 'bg-red-600 text-white hover:bg-red-700' : 'bg-yellow-400 text-gray-800 hover:bg-yellow-500'
                      }`}
                      title={p.hasAlert ? 'Marcar como Intimação RESOLVIDA' : 'Marcar como Intimação PENDENTE'}
                      disabled={!userId || editing.id === p.id} 
                    >
                      <BellAlertIcon className="w-6 h-6" />
                    </button>
                    
                    {/* Botão de Deletar */}
                    <button
                      onClick={() => handleDeleteProcess(p.id)}
                      className="p-3 rounded-full bg-gray-200 text-gray-600 hover:bg-red-100 hover:text-red-600 transition duration-150 transform hover:scale-105 shadow-md"
                      title="Deletar Processo"
                      disabled={!userId || editing.id === p.id}
                    >
                      <TrashIcon className="w-6 h-6" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        
        <footer className="mt-10 pt-6 border-t border-gray-200 text-center text-sm text-gray-500">
            <p>Seus dados estão seguros e sendo gerenciados pelo Firestore. O ID do seu usuário é a chave para seus dados privados.</p>
        </footer>
      </div>
    </div>
  );
};

export default App;