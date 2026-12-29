# TaskFlow Server

TaskFlow Server is the backend REST API for the TaskFlow mobile application. It is developed using Node.js and Express.js, with MongoDB as its database.

The server handles authentication, task management, team operations, and notifications.

## Technologies Used

- Node.js
- Express.js
- MongoDB
- JWT Authentication
- Cloudinary
- Vercel

## Project Structure

```text
Server/
├── config/
│   ├── cloudinary.js
│   └── db.js
├── middleware/
│   ├── adminMiddleware.js
│   ├── authMiddleware.js
│   └── managerMiddleware.js
├── routes/
│   ├── auth.js
│   ├── notifications.js
│   └── tasks.js
├── index.js
├── package.json
└── vercel.json
```

## Installation and Setup

### Requirements

- Node.js
- npm
- MongoDB database
- Cloudinary account
- Vercel account

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Create a `.env` file in the Server directory.

```env
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret
```

Also configure the Cloudinary environment variables required by `config/cloudinary.js`.

Never commit your `.env` file or expose private credentials.

### 3. Start the Server

Run the start script defined in `package.json`:

```bash
npm start
```

## API Endpoints

| Endpoint | Description |
|---|---|
| `/` | Server status |
| `/api/health` | Server and database health check |
| `/api/auth` | Authentication and user/team operations |
| `/api/tasks` | Task management |
| `/api/notifications` | Notification management |

Protected endpoints require valid authentication.

## Database

TaskFlow uses MongoDB for data storage.

Database name:

```text
TaskFlow
```

The database connection is managed through `config/db.js` using the `MONGO_URI` environment variable.

## Deployment

The backend is deployed using Vercel.

Deployment URL:

https://taskflow-server-two.vercel.app

### Deployment Steps

1. Push the server code to GitHub.
2. Import the repository into Vercel.
3. Configure the required environment variables in Vercel.
4. Deploy the project.
5. Verify the deployment using:

```text
https://taskflow-server-two.vercel.app/api/health
```

## Security

- Keep database credentials private.
- Use a strong JWT secret.
- Never commit `.env` files.
- Store production secrets in Vercel environment variables.
- Protect API routes using authentication and authorization middleware.

## Author

TaskFlow Development Team