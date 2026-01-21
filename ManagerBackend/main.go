// ```
// project-manager/
// ├── manager/                    # Central manager server
// │   ├── main.go
// │   ├── handlers.go
// │   ├── models.go
// │   ├── websocket.go
// │   ├── go.mod
// │   └── go.sum
// ├── agent/                      # Agent binary (deploy on each machine)
// │   ├── main.go
// │   ├── handlers.go
// │   ├── models.go
// │   ├── process_manager.go
// │   ├── go.mod
// │   └── go.sum
// └── frontend/                   # React dashboard
//     ├── src/
//     │   ├── App.jsx
//     │   ├── components/
//     │   │   ├── MachineCard.jsx
//     │   │   ├── ProjectCard.jsx
//     │   │   └── AddMachineModal.jsx
//     │   └── index.css
//     ├── package.json
//     └── vite.config.js
// ```

package main

import (
	"encoding/json"
	"log"
	"net/http"
	"sync"

	"github.com/gorilla/websocket"
)

type Agent struct {
	ID        string    `json:"id"`
	Hostname  string    `json:"hostname"`
	URL       string    `json:"url"`
	Connected bool      `json:"connected"`
	Projects  []Project `json:"projects"`
}

type Project struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Path    string `json:"path"`
	Command string `json:"command"`
	LogPath string `json:"log_path"`
	Running bool   `json:"running"`
	PID     int    `json:"pid"`
}

type Message struct {
	Type    string      `json:"type"` // "command", "status", "heartbeat"
	AgentID string      `json:"agent_id"`
	Data    interface{} `json:"data"`
}

var (
	agents   = make(map[string]*Agent)
	mu       = sync.RWMutex{}
	upgrader = websocket.Upgrader{
		CheckOrigin: func(r *http.Request) bool { return true },
	}
	agentConnections = make(map[string]*websocket.Conn)
)

func enableCORS(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
}

func corsMiddleware(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		enableCORS(w)
		if r.Method == "OPTIONS" {
			w.WriteHeader(http.StatusOK)
			return
		}
		next(w, r)
	}
}

func main() {
	http.HandleFunc("/api/agents", corsMiddleware(listAgents))
	http.HandleFunc("/api/agents/register", corsMiddleware(registerAgent))
	http.HandleFunc("/api/agents/", corsMiddleware(commandAgent))
	http.HandleFunc("/ws/agent", wsAgent)
	http.HandleFunc("/ws/client", wsClient)

	log.Println("Manager running on :8080")
	log.Fatal(http.ListenAndServe(":8080", nil))
}

func listAgents(w http.ResponseWriter, r *http.Request) {
	mu.RLock()
	defer mu.RUnlock()

	agentList := make([]*Agent, 0)
	for _, a := range agents {
		agentList = append(agentList, a)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(agentList)
}

func registerAgent(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var agent Agent
	json.NewDecoder(r.Body).Decode(&agent)

	mu.Lock()
	agents[agent.ID] = &agent
	mu.Unlock()

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(agent)
}

func commandAgent(w http.ResponseWriter, r *http.Request) {
	agentID := r.URL.Path[len("/api/agents/"):]
	action := r.URL.Query().Get("action")
	projectID := r.URL.Query().Get("project_id")

	mu.RLock()
	conn, exists := agentConnections[agentID]
	mu.RUnlock()

	if !exists {
		http.Error(w, "Agent not connected", http.StatusBadRequest)
		return
	}

	msg := Message{
		Type:    "command",
		AgentID: agentID,
		Data: map[string]string{
			"action":     action,
			"project_id": projectID,
		},
	}

	conn.WriteJSON(msg)
	w.WriteHeader(http.StatusOK)
}

func wsAgent(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Println("Upgrade error:", err)
		return
	}
	defer conn.Close()

	var agentID string
	for {
		var msg Message
		err := conn.ReadJSON(&msg)
		if err != nil {
			log.Println("Read error:", err)
			break
		}

		if msg.Type == "register" {
			data := msg.Data.(map[string]interface{})
			agentID = data["id"].(string)
			hostname := ""
			if h, ok := data["hostname"].(string); ok {
				hostname = h
			}

			// Extract projects from registration data
			var projectsList []Project
			if projectsRaw, ok := data["projects"]; ok {
				if projectsArray, ok := projectsRaw.([]interface{}); ok {
					for _, p := range projectsArray {
						if projectMap, ok := p.(map[string]interface{}); ok {
							project := Project{
								ID:      getString(projectMap, "id"),
								Name:    getString(projectMap, "name"),
								Path:    getString(projectMap, "path"),
								Command: getString(projectMap, "command"),
								LogPath: getString(projectMap, "log_path"),
								Running: getBool(projectMap, "running"),
								PID:     getInt(projectMap, "pid"),
							}
							projectsList = append(projectsList, project)
						}
					}
				}
			}

			mu.Lock()
			agentConnections[agentID] = conn
			// Add agent to agents map
			agents[agentID] = &Agent{
				ID:        agentID,
				Hostname:  hostname,
				Connected: true,
				Projects:  projectsList,
			}
			mu.Unlock()
			log.Println("Agent registered:", agentID)
		}

		if msg.Type == "status" {
			broadcastToClients(msg)
		}
	}

	mu.Lock()
	delete(agentConnections, agentID)
	if agent, exists := agents[agentID]; exists {
		agent.Connected = false
	}
	mu.Unlock()
	log.Println("Agent disconnected:", agentID)
}

func wsClient(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Println("Upgrade error:", err)
		return
	}
	defer conn.Close()

	// Register this client connection
	clientMu.Lock()
	clientConnections = append(clientConnections, conn)
	clientMu.Unlock()

	for {
		var msg Message
		err := conn.ReadJSON(&msg)
		if err != nil {
			log.Println("Read error:", err)
			break
		}

		if msg.Type == "command" || msg.Type == "add_project" || msg.Type == "delete_project" {
			mu.RLock()
			agentConn, exists := agentConnections[msg.AgentID]
			mu.RUnlock()

			if exists {
				agentConn.WriteJSON(msg)
			}
		}
	}

	// Unregister this client connection on disconnect
	clientMu.Lock()
	for i, c := range clientConnections {
		if c == conn {
			clientConnections = append(clientConnections[:i], clientConnections[i+1:]...)
			break
		}
	}
	clientMu.Unlock()
}

var clientConnections []*websocket.Conn
var clientMu = sync.RWMutex{}

func getString(m map[string]interface{}, key string) string {
	if v, ok := m[key]; ok {
		if s, ok := v.(string); ok {
			return s
		}
	}
	return ""
}

func getBool(m map[string]interface{}, key string) bool {
	if v, ok := m[key]; ok {
		if b, ok := v.(bool); ok {
			return b
		}
	}
	return false
}

func getInt(m map[string]interface{}, key string) int {
	if v, ok := m[key]; ok {
		if f, ok := v.(float64); ok {
			return int(f)
		}
	}
	return 0
}

func broadcastToClients(msg Message) {
	clientMu.RLock()
	defer clientMu.RUnlock()

	for _, conn := range clientConnections {
		conn.WriteJSON(msg)
	}
}

// ## Setup & Deployment

// ### 1. Build Manager
// ```bash
// cd manager
// go build -o manager
// ./manager
// ```

// ### 2. Build Agent
// ```bash
// cd agent
// go build -o agent
// ```

// ### 3. Deploy Agent on each machine
// ```bash
// # Copy agent binary to remote machine
// scp agent user@remote-machine:/opt/project-agent/

// # Run on remote machine
// /opt/project-agent/agent
// ```

// ### 4. Run React Frontend
// ```bash
// npm install
// npm run dev
// ```

// ### 5. Add machines in UI
// - Click "Add Machine"
// - Enter the agent ID, hostname, and the agent's WebSocket URL
// - Agent will appear when it connects

// ---

// ## Notes

// - **Agent auto-reconnects** if connection drops
// - **Manager broadcasts** status updates to all connected clients
// - **CORS/Firewall**: Ensure WebSocket ports (8080, agent ports) are accessible
// - **Production**: Use authentication tokens, TLS/SSL, environment variables for URLs
