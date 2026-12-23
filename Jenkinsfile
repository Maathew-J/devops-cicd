
pipeline {
    agent any

    stages {

        stage('Checkout') {
            steps {
                echo 'Fetching source code from GitHub'
                checkout scm
            }
        }

        stage('Build') {
            steps {
                echo 'Building Docker image'
                sh 'docker build -t devops-portfolio:latest .'
            }
        }

        stage('Deploy') {
            steps {
                echo 'Deploying application'

                sh '''
                    docker stop devops-portfolio || true
                    docker rm devops-portfolio || true

                    docker run -d \
                        --name devops-portfolio \
                        -p 8081:80 \
                        devops-portfolio:latest
                '''
            }
        }
    }

    post {
        success {
            echo 'Deployment successful!'
        }

        failure {
            echo 'Deployment failed. Check console output.'
        }
    }
}
