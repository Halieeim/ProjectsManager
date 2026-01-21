// import logo from './logo.svg';
// import './App.css';

// function App() {
//   return (
//     <div className="App">
//       <header className="App-header">
//         <img src={logo} className="App-logo" alt="logo" />
//         <p>
//           Edit <code>src/App.js</code> and save to reload.
//         </p>
//         <a
//           className="App-link"
//           href="https://reactjs.org"
//           target="_blank"
//           rel="noopener noreferrer"
//         >
//           Learn React
//         </a>
//       </header>
//     </div>
//   );
// }

// export default App;

import React, { useState, useEffect } from 'react';
import { Play, Square, RotateCw, Loader, Server, RefreshCw, CheckCircle, XCircle, ChevronDown, FileText, Plus, Trash2 } from 'lucide-react';

export default function ProjectManager() {
  const [machines, setMachines] = useState([]);
  const [loading, setLoading] = useState(false);
  const [ws, setWs] = useState(null);
  const [commandLoading, setCommandLoading] = useState({});
  const [notification, setNotification] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [expandedAgent, setExpandedAgent] = useState(null);
  const [showAddProjectForm, setShowAddProjectForm] = useState(null);
  const [newProject, setNewProject] = useState({ name: '', command: '', logPath: '' });

  useEffect(() => {
    // Fetch initial agents
    fetchAgents();

    const websocket = new WebSocket('ws://localhost:8080/ws/client');
    
    websocket.onopen = () => {
      console.log('Connected to manager');
      setWs(websocket);
      setWsConnected(true);
    };

    websocket.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === 'status') {
        updateMachineStatus(msg.agent_id, msg.data);
      }
    };

    websocket.onerror = (error) => {
      console.error('WebSocket error:', error);
      setWsConnected(false);
    };
    websocket.onclose = () => {
      console.log('Disconnected from manager');
      setWsConnected(false);
    };

    return () => websocket.close();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchAgents = async () => {
    setLoading(true);
    try {
      const response = await fetch('http://localhost:8080/api/agents');
      if (response.ok) {
        const agents = await response.json();
        setMachines(agents || []);
        showNotification('Agents refreshed successfully');
      } else {
        console.error('Failed to fetch agents:', response.status);
        showNotification('Failed to fetch agents: ' + response.status, 'error');
      }
    } catch (error) {
      console.error('Failed to fetch agents:', error.message);
      showNotification('Failed to fetch agents. Make sure the manager backend is running on localhost:8080', 'error');
    } finally {
      setLoading(false);
    }
  };

  const showNotification = (message, type = 'success') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 3000);
  };

  const toggleAgent = (machineID) => {
    setExpandedAgent(expandedAgent === machineID ? null : machineID);
  };

  const handleAddProject = (agentID) => {
    if (!newProject.name || !newProject.command) {
      showNotification('Project name and command are required', 'error');
      return;
    }

    const projectID = `${agentID}-${newProject.name.toLowerCase().replace(/\s+/g, '-')}`;

    if (!ws) {
      showNotification('Not connected to manager', 'error');
      return;
    }

    ws.send(JSON.stringify({
      type: 'add_project',
      agent_id: agentID,
      data: {
        id: projectID,
        name: newProject.name,
        command: newProject.command,
        log_path: newProject.logPath,
      },
    }));

    setNewProject({ name: '', command: '', logPath: '' });
    setShowAddProjectForm(null);
    showNotification('Project added successfully');
  };

  const handleDeleteProject = (agentID, projectID) => {
    if (!ws) {
      showNotification('Not connected to manager', 'error');
      return;
    }

    ws.send(JSON.stringify({
      type: 'delete_project',
      agent_id: agentID,
      data: {
        project_id: projectID,
      },
    }));

    showNotification('Project deleted successfully');
  };

  const updateMachineStatus = (agentID, data) => {
    setMachines(prev => {
      const updated = [...prev];
      const machine = updated.find(m => m.id === agentID);
      if (machine) {
        machine.projects = data.projects;
        machine.connected = true;
      }
      return updated;
    });
  };


  const handleCommand = (machineID, projectID, action) => {
    if (!ws) {
      showNotification('Not connected to manager', 'error');
      return;
    }

    const key = `${machineID}-${projectID}-${action}`;
    setCommandLoading(prev => ({ ...prev, [key]: true }));

    ws.send(JSON.stringify({
      type: 'command',
      agent_id: machineID,
      data: {
        action,
        project_id: projectID,
      },
    }));

    // Simulate command sent (in real app, wait for confirmation)
    setTimeout(() => {
      setCommandLoading(prev => ({ ...prev, [key]: false }));
      showNotification(`${action.charAt(0).toUpperCase() + action.slice(1)} command sent to ${projectID}`);
    }, 1000);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-4 md:p-8">
      <div className="max-w-7xl mx-auto">
        {notification && (
          <div className={`fade-in mb-6 p-4 rounded-lg flex items-center gap-3 backdrop-blur-sm border ${
            notification.type === 'success' 
              ? 'bg-gradient-to-r from-green-500/10 to-emerald-500/10 border-green-500/30 text-green-200' 
              : 'bg-gradient-to-r from-red-500/10 to-rose-500/10 border-red-500/30 text-red-200'
          }`}>
            {notification.type === 'success' ? <CheckCircle size={20} /> : <XCircle size={20} />}
            <span className="font-medium">{notification.message}</span>
          </div>
        )}

        {/* Header */}
        <div className="mb-12">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-4">
              <div className="relative">
                <div className="absolute inset-0 bg-gradient-to-r from-blue-600 to-purple-600 rounded-full blur opacity-75 group-hover:opacity-100 transition duration-300"></div>
                <div className="relative bg-slate-900 p-4 rounded-full">
                  <Server size={32} className="text-blue-400" />
                </div>
              </div>
              <div>
                <h1 className="text-4xl md:text-5xl font-bold bg-gradient-to-r from-blue-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">
                  Project Manager
                </h1>
                <p className="text-slate-400 text-lg mt-2">Distributed project management system</p>
              </div>
            </div>
            <div className="flex items-center gap-3 bg-slate-800/50 backdrop-blur-sm px-4 py-3 rounded-full border border-slate-700/50">
              <div className={`w-3 h-3 rounded-full ${wsConnected ? 'bg-green-500' : 'bg-red-500'} pulse-dot`} />
              <span className={`text-sm font-medium ${wsConnected ? 'text-green-400' : 'text-red-400'}`}>
                {wsConnected ? 'Connected' : 'Disconnected'}
              </span>
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className="mb-8 flex gap-3 flex-wrap">
          <button
            onClick={fetchAgents}
            className="btn-secondary flex items-center gap-2"
            disabled={loading}
          >
            {loading ? <Loader size={20} className="animate-spin" /> : <RefreshCw size={20} />}
            Refresh
          </button>
          <div className="ml-auto text-slate-400 text-sm pt-2">
            {machines.length} machine{machines.length !== 1 ? 's' : ''} registered
          </div>
        </div>


        {/* Machines Grid */}
        {machines.length === 0 ? (
          <div className="text-center py-16">
            <div className="mb-4 flex justify-center">
              <Server size={64} className="text-slate-600" />
            </div>
            <h3 className="text-2xl font-bold text-slate-300 mb-2">No Machines Connected</h3>
            <p className="text-slate-400 mb-6">Waiting for agents to connect</p>
          </div>
        ) : (
          <div className="space-y-6">
            {machines.map(machine => (
              <div key={machine.id} className="fade-in rounded-xl backdrop-blur-sm border border-slate-700/50 bg-gradient-to-br from-slate-800/40 to-slate-800/20 glass-effect overflow-hidden relative">
                {/* Background Glow */}
                <div className="absolute top-0 right-0 w-96 h-96 bg-gradient-to-br from-blue-500/5 to-purple-500/5 rounded-full -mr-48 -mt-48 pointer-events-none"></div>
                
                <div className="relative z-10">
                  {/* Machine Header - Clickable */}
                  <div
                    onClick={() => toggleAgent(machine.id)}
                    className="p-6 cursor-pointer hover:bg-slate-800/20 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-4">
                        <div className="bg-gradient-to-br from-blue-500/20 to-purple-500/20 p-3 rounded-lg border border-blue-500/20">
                          <Server size={28} className="text-blue-400" />
                        </div>
                        <div>
                          <h2 className="text-2xl font-bold text-white">{machine.hostname}</h2>
                          <p className="text-sm text-slate-400 font-mono">{machine.id}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className={`status-badge ${machine.connected ? 'status-connected' : 'status-disconnected'}`}>
                          <span className={`w-2 h-2 rounded-full ${machine.connected ? 'bg-green-500' : 'bg-red-500'}`}></span>
                          {machine.connected ? 'Connected' : 'Disconnected'}
                        </div>
                        <ChevronDown
                          size={24}
                          className={`text-slate-400 transition-transform ${expandedAgent === machine.id ? 'rotate-180' : ''}`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Projects Section - Only show if expanded */}
                  {expandedAgent === machine.id && (
                    <div className="p-6 border-t border-slate-700/50">
                      <div className="mb-4 flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Projects</h3>
                          <div className="w-12 h-1 bg-gradient-to-r from-blue-500 to-purple-500 rounded mt-2"></div>
                        </div>
                        <button
                          onClick={() => setShowAddProjectForm(showAddProjectForm === machine.id ? null : machine.id)}
                          className="btn-primary flex items-center gap-2 py-2 px-3 text-sm"
                          title="Add new project"
                        >
                          <Plus size={16} />
                          Add Project
                        </button>
                      </div>

                      {/* Add Project Form */}
                      {showAddProjectForm === machine.id && (
                        <div className="mb-6 p-4 rounded-lg bg-slate-700/30 border border-slate-600/50">
                          <h4 className="text-sm font-semibold text-white mb-4">Add New Project</h4>
                          <div className="space-y-3">
                            <div>
                              <label className="block text-xs font-semibold text-slate-300 mb-1">Project Name</label>
                              <input
                                type="text"
                                value={newProject.name}
                                onChange={(e) => setNewProject({ ...newProject, name: e.target.value })}
                                placeholder="e.g., My Web App"
                                className="w-full bg-slate-600/50 text-white px-3 py-2 rounded border border-slate-500/50 focus:border-blue-500/50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition text-sm"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-300 mb-1">Command to Run</label>
                              <input
                                type="text"
                                value={newProject.command}
                                onChange={(e) => setNewProject({ ...newProject, command: e.target.value })}
                                placeholder="e.g., npm start"
                                className="w-full bg-slate-600/50 text-white px-3 py-2 rounded border border-slate-500/50 focus:border-blue-500/50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition text-sm"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-300 mb-1">Log File Path (Optional)</label>
                              <input
                                type="text"
                                value={newProject.logPath}
                                onChange={(e) => setNewProject({ ...newProject, logPath: e.target.value })}
                                placeholder="e.g., /var/log/app.log"
                                className="w-full bg-slate-600/50 text-white px-3 py-2 rounded border border-slate-500/50 focus:border-blue-500/50 focus:outline-none focus:ring-2 focus:ring-blue-500/20 transition text-sm"
                              />
                            </div>
                            <div className="flex gap-2 pt-2">
                              <button
                                onClick={() => handleAddProject(machine.id)}
                                className="btn-success flex-1 py-2 text-sm"
                              >
                                Add Project
                              </button>
                              <button
                                onClick={() => {
                                  setShowAddProjectForm(null);
                                  setNewProject({ name: '', command: '', logPath: '' });
                                }}
                                className="btn-secondary flex-1 py-2 text-sm"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {machine.projects?.length === 0 ? (
                        <div className="text-center py-8 bg-slate-700/20 rounded-lg border border-slate-600/30">
                          <Server size={32} className="mx-auto text-slate-500 mb-2" />
                          <p className="text-slate-400">No projects on this machine</p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {machine.projects?.map(project => (
                          <div key={project.id} className="project-card bg-slate-700/30 border border-slate-600/30 rounded-lg p-4 relative overflow-hidden group">
                            {/* Hover Background */}
                            <div className="absolute inset-0 bg-gradient-to-br from-blue-500/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"></div>
                            
                            <div className="relative z-10">
                              {/* Project Info */}
                              <div className="mb-4">
                                <div className="flex items-start justify-between mb-2">
                                  <h3 className="font-semibold text-white text-base flex-1 pr-2">{project.name}</h3>
                                  <div className="flex items-center gap-2">
                                    <span className={`flex-shrink-0 w-2 h-2 rounded-full ${project.running ? 'bg-green-500' : 'bg-red-500'} pulse-dot`} />
                                    <button
                                      onClick={() => handleDeleteProject(machine.id, project.id)}
                                      className="p-1 text-slate-400 hover:text-red-400 transition"
                                      title="Delete project"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </div>
                                <p className="text-xs text-slate-400 truncate max-w-xs hover:text-slate-300 cursor-help" title={project.path}>
                                  {project.path}
                                </p>
                              </div>

                              {/* Status Info */}
                              <div className="flex items-center gap-3 mb-4 pb-4 border-b border-slate-600/30">
                                <span className={`text-xs font-semibold px-2 py-1 rounded-full ${project.running ? 'status-running' : 'status-stopped'}`}>
                                  {project.running ? 'Running' : 'Stopped'}
                                </span>
                                {project.pid && (
                                  <span className="text-xs text-slate-500 flex items-center gap-1">
                                    <span className="text-slate-600">PID:</span>
                                    <span className="font-mono text-slate-400">{project.pid}</span>
                                  </span>
                                )}
                              </div>

                              {/* Action Buttons */}
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  onClick={() => handleCommand(machine.id, project.id, 'start')}
                                  disabled={commandLoading[`${machine.id}-${project.id}-start`] || project.running || !machine.connected}
                                  className="btn-success flex items-center justify-center gap-2 py-2 text-sm"
                                  title={project.running ? 'Already running' : 'Start project'}
                                >
                                  {commandLoading[`${machine.id}-${project.id}-start`] ? (
                                    <Loader size={16} className="animate-spin" />
                                  ) : (
                                    <Play size={16} />
                                  )}
                                  Start
                                </button>

                                <button
                                  onClick={() => handleCommand(machine.id, project.id, 'stop')}
                                  disabled={commandLoading[`${machine.id}-${project.id}-stop`] || !project.running || !machine.connected}
                                  className="btn-danger flex items-center justify-center gap-2 py-2 text-sm"
                                  title={!project.running ? 'Already stopped' : 'Stop project'}
                                >
                                  {commandLoading[`${machine.id}-${project.id}-stop`] ? (
                                    <Loader size={16} className="animate-spin" />
                                  ) : (
                                    <Square size={16} />
                                  )}
                                  Stop
                                </button>

                                <button
                                  onClick={() => handleCommand(machine.id, project.id, 'restart')}
                                  disabled={commandLoading[`${machine.id}-${project.id}-restart`] || !machine.connected}
                                  className="btn-info flex items-center justify-center gap-2 py-2 text-sm"
                                  title="Restart project"
                                >
                                  {commandLoading[`${machine.id}-${project.id}-restart`] ? (
                                    <Loader size={16} className="animate-spin" />
                                  ) : (
                                    <RotateCw size={16} />
                                  )}
                                  Restart
                                </button>

                                <button
                                  onClick={() => showNotification(`Logs for ${project.name} - Coming soon`)}
                                  disabled={!machine.connected}
                                  className="btn-secondary flex items-center justify-center gap-2 py-2 text-sm"
                                  title="View logs"
                                >
                                  <FileText size={16} />
                                  Logs
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Footer */}
        <div className="mt-16 pt-8 border-t border-slate-700/30 text-center text-slate-500 text-sm">
          <p>Distributed Project Manager v1.0 • Real-time monitoring and control</p>
        </div>
      </div>
    </div>
  );
}
