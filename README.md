# Projects Manager

### Intro
Imagine that you have several projects deployed on multiple local machines, you need to monitor their status, and administrate these deployed instances by applying some actions like start, stop, restart,
Here comes ProjectsManager's turn.

This projectsManager consists of three parts:
* Frontend (React), that enables user to add projects to be monitored/administrated or delete projects (not physically, just won't be observed).
* Dashboard Backend (GO), that receives user requests directly through RestAPIs.
* Agent Backend (GO), which must be running on each machine to apply action by executing the requested commands.

Usually to do this, you will use openshift, which is good enough, but here are some drawbacks while using openshift:
* Each project need to be containerized (e.g. docker image)
* You'll need devops or operation team to set up your own kubernetes cluster

### So how this works?
* On Agent startup, it connects to the Dashboard backend automatically through websocket.
* Connect agents will be displayed on the dashboard frontend
* Now, user can add a project on one of the connected agents to be administrated (project must be deployed physically on this agent's machine before doing this step).
you will be requested to enter some data like project name and command that will be executed to start this project when you click start button.
* Then, agent will write these project details in json file to be reloaded later if the agent it self got restarted.
* Now agent can execute OS commands to start/stop/restart this project.

#### Pros
* No need to upload projects physically either as an image or a regular build folder
* Installation is very easy, you need to run Dashboard Backend & Frontend on single machine or separate them, and run agent on each machine that has projects deployed on it, so only one developer can handle this. 
Therefore, no need for operations team to set-up a cluster.
* You can also see project's logs by adding the logs file path for each project.

#### Cons
* Doesn't handle networks (loadbalancing, api-gateway, proxies, routing).
