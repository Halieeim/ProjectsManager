package main

import (
	"encoding/json"
	"log"
	"net"
	"net/url"
	"os"
	"os/exec"
	"sync"

	"github.com/gorilla/websocket"
)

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
	Type    string      `json:"type"`
	AgentID string      `json:"agent_id"`
	Data    interface{} `json:"data"`
}

const projectsFile = "projects.json"

var (
	agentID  = getHostname()
	projects = make(map[string]*Project)
	mu       = sync.RWMutex{}
	conn     *websocket.Conn
)

func main() {
	managerURL := "ws://localhost:8080/ws/agent"
	var err error
	conn, _, err = websocket.DefaultDialer.Dial(managerURL, nil)
	if err != nil {
		log.Fatal("Failed to connect to manager:", err)
	} else {
		log.Println("Connected to manager")
	}
	defer conn.Close()

	done := make(chan struct{})

	go listenToManager(conn, done)

	loadProjects()
	registerWithManager(conn)
	sendStatus()

	<-done // block main safely
}

func registerWithManager(conn *websocket.Conn) {
	mu.RLock()
	projectList := make([]Project, 0)
	for _, p := range projects {
		projectList = append(projectList, *p)
	}
	mu.RUnlock()

	msg := Message{
		Type:    "register",
		AgentID: agentID,
		Data: map[string]interface{}{
			"id":       agentID,
			"hostname": getLocalIP(),
			"projects": projectList,
		},
	}
	conn.WriteJSON(msg)
}

func loadProjects() {
	data, err := os.ReadFile(projectsFile)
	if err != nil {
		// File doesn't exist, create default projects
		log.Println("Projects file not found, creating default projects...")
		return
	}

	var loadedProjects map[string]*Project
	err = json.Unmarshal(data, &loadedProjects)
	if err != nil {
		log.Println("Error reading projects file:", err)
		return
	}

	projects = loadedProjects
	log.Printf("Loaded %d projects from file\n", len(projects))
	sendStatus()
}

func saveProjects() {
	mu.RLock()
	defer mu.RUnlock()

	data, err := json.MarshalIndent(projects, "", "  ")
	if err != nil {
		log.Println("Error marshaling projects:", err)
		return
	}

	err = os.WriteFile(projectsFile, data, 0644)
	if err != nil {
		log.Println("Error writing projects file:", err)
		return
	}

	log.Println("Projects saved to file")
	sendStatus()
}

func listenToManager(conn *websocket.Conn, done chan struct{}) {
	for {
		var msg Message
		err := conn.ReadJSON(&msg)
		if err != nil {
			log.Println("Connection closed, reconnecting...")
			reconnect()
			continue
		}

		switch msg.Type {
		case "command":
			handleCommand(msg)
		case "add_project":
			handleAddProject(msg)
		case "delete_project":
			handleDeleteProject(msg)
		}
	}
}

func handleCommand(msg Message) {
	data := msg.Data.(map[string]interface{})
	action := data["action"].(string)
	projectID := data["project_id"].(string)

	mu.RLock()
	project, exists := projects[projectID]
	mu.RUnlock()

	if !exists {
		return
	}

	switch action {
	case "start":
		startProject(project)
	case "stop":
		stopProject(project)
	case "restart":
		stopProject(project)
		startProject(project)
	}

	sendStatus()
}

func handleAddProject(msg Message) {
	data := msg.Data.(map[string]interface{})
	projectID, _ := data["id"].(string)
	projectName, _ := data["name"].(string)
	command, _ := data["command"].(string)
	logPath, _ := data["log_path"].(string)

	if projectID == "" || projectName == "" || command == "" {
		log.Println("Invalid project data")
		return
	}

	mu.Lock()
	projects[projectID] = &Project{
		ID:      projectID,
		Name:    projectName,
		Path:    "",
		Command: command,
		LogPath: logPath,
		Running: false,
		PID:     0,
	}
	mu.Unlock()

	log.Printf("Added project: %s\n", projectName)
	saveProjects()
	sendStatus()
	loadProjects()
}

func handleDeleteProject(msg Message) {
	data := msg.Data.(map[string]interface{})
	projectID, _ := data["project_id"].(string)

	if projectID == "" {
		log.Println("Invalid project ID")
		return
	}

	mu.Lock()
	if project, exists := projects[projectID]; exists {
		if project.Running {
			mu.Unlock()
			stopProject(project)
			mu.Lock()
		}
		delete(projects, projectID)
	}
	mu.Unlock()

	log.Printf("Deleted project: %s\n", projectID)
	saveProjects()
	sendStatus()
}

func startProject(p *Project) {
	cmd := exec.Command("sh", "-c", p.Command)
	cmd.Dir = p.Path
	err := cmd.Start()
	if err != nil {
		log.Println("Error starting project:", err)
		return
	}

	mu.Lock()
	p.Running = true
	p.PID = cmd.Process.Pid
	mu.Unlock()

	log.Printf("Started project %s (PID: %d)\n", p.Name, cmd.Process.Pid)
}

func stopProject(p *Project) {
	if p.PID == 0 {
		return
	}

	proc, err := os.FindProcess(p.PID)
	if err != nil {
		log.Println("Process not found:", err)
		return
	}

	proc.Signal(os.Interrupt)

	mu.Lock()
	p.Running = false
	p.PID = 0
	mu.Unlock()

	log.Printf("Stopped project %s\n", p.Name)
}

func sendStatus() {
	mu.RLock()
	projectList := make([]Project, 0)
	for _, p := range projects {
		projectList = append(projectList, *p)
	}
	mu.RUnlock()

	msg := Message{
		Type:    "status",
		AgentID: agentID,
		Data: map[string]interface{}{
			"hostname": getLocalIP(),
			"projects": projectList,
		},
	}
	conn.WriteJSON(msg)
}

func getLocalIP() string {
	conn, err := net.Dial("udp", "8.8.8.8:80")
	if err != nil {
		log.Println("Error getting IP:", err)
		return "unknown"
	}
	defer conn.Close()

	localAddr := conn.LocalAddr().(*net.UDPAddr)
	return localAddr.IP.String()
}

func reconnect() {
	for {
		u := url.URL{Scheme: "ws", Host: "localhost:8080", Path: "/ws/agent"}
		var err error
		conn, _, err = websocket.DefaultDialer.Dial(u.String(), nil)
		if err == nil {
			registerWithManager(conn)
			break
		}
		log.Println("Reconnecting in 5 seconds...")
		// time.Sleep(5 * time.Second)
	}
}

func getHostname() string {
	host, _ := os.Hostname()
	return host
}
