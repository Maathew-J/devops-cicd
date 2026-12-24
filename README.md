
# DevOps Portfolio - CI/CD Deployment

A simple portfolio website deployed using Docker and Jenkins CI/CD pipeline on AWS EC2.

## Technologies Used

- HTML
- Git and GitHub
- AWS EC2
- Jenkins
- Docker
- Nginx

## Project Structure

```text
devops-cicd/
├── index.html
├── Dockerfile
├── Jenkinsfile
└── README.md
```

## CI/CD Workflow

1. Source code is maintained in GitHub.
2. Jenkins fetches the source code.
3. Jenkins builds a Docker image.
4. Jenkins deploys the application as a Docker container.
5. Nginx serves the website.

## Deployment

The application runs inside a Docker container.

Port mapping: `8081:80`

## Author

DevOps Deployment Team.
