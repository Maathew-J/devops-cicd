pipeline {
    agent any

    environment {
        COMPOSE_PROJECT_NAME = 'dm-sim-new'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Prepare Environment') {
            steps {
                withCredentials([
                    string(
                        credentialsId: 'dm-sim-jwt-secret',
                        variable: 'JWT_SECRET'
                    )
                ]) {
                    sh '''
                        umask 077
                        cat > .env <<EOF
JWT_SECRET=${JWT_SECRET}
JWT_EXPIRES_IN=7d
CORS_ORIGIN=http://16.179.139.20:8082
ALLOW_ROLE_SWITCH=false
EOF
                    '''
                }
            }
        }

        stage('Build and Deploy') {
            steps {
                sh '''
                    docker compose config --quiet
                    docker compose up -d --build --remove-orphans
                '''
            }
        }

        stage('Health Check') {
            steps {
                sh '''
                    for i in $(seq 1 20); do
                        if curl -fsS http://localhost:5001/health; then
                            echo "Backend is healthy"
                            exit 0
                        fi
                        sleep 3
                    done

                    echo "Backend health check failed"
                    exit 1
                '''
            }
        }
    }

    post {
        success {
            echo 'DM Sim Labs deployment successful!'
        }
        failure {
            echo 'Deployment failed. Check console output.'
        }
    }
}